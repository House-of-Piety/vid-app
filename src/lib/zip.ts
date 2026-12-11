/**
 * Minimal ZIP reader/writer for study packs (media + .vtt + .quiz.json).
 *
 * Reading never loads the whole archive: only the central directory and each
 * entry's local header are read with Blob.slice(). Stored entries (method 0,
 * what the study skill writes) become a zero-copy slice of the zip; deflated
 * entries are inflated with DecompressionStream('deflate-raw'). ZIP64 is
 * supported both ways, so packs over 4 GB work.
 *
 * Writing always stores (no compression: media is already compressed) and
 * builds the zip Blob from references to the original files, so only the
 * CRC-32 pass reads the data.
 */

export interface ZipEntry {
  name: string;
  /** Uncompressed size. */
  size: number;
  compressedSize: number;
  method: number;
  crc: number;
  /** Offset of the local file header. */
  offset: number;
}

const SIG_EOCD = 0x06054b50;
const SIG_EOCD64 = 0x06064b50;
const SIG_LOC64 = 0x07064b50;
const SIG_CEN = 0x02014b50;
const SIG_LOC = 0x04034b50;
const MAX32 = 0xffffffff;

async function bytes(blob: Blob, start: number, end: number): Promise<DataView> {
  return new DataView(await blob.slice(start, end).arrayBuffer());
}

const u64 = (v: DataView, o: number) => v.getUint32(o, true) + v.getUint32(o + 4, true) * 2 ** 32;

/** List the entries of a zip (directories and macOS metadata skipped). */
export async function readZip(blob: Blob): Promise<ZipEntry[]> {
  // End of central directory: 22 bytes + up to 64 KB comment.
  const tailStart = Math.max(0, blob.size - 22 - 65535);
  const tail = await bytes(blob, tailStart, blob.size);
  let eocd = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) {
    if (tail.getUint32(i, true) === SIG_EOCD) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('No es un archivo zip.');
  let count = tail.getUint16(eocd + 10, true);
  let cdSize = tail.getUint32(eocd + 12, true);
  let cdOffset = tail.getUint32(eocd + 16, true);
  if (count === 0xffff || cdSize === MAX32 || cdOffset === MAX32) {
    const loc = eocd - 20;
    if (loc < 0 || tail.getUint32(loc, true) !== SIG_LOC64) throw new Error('Archivo ZIP64 dañado.');
    const e64Offset = u64(tail, loc + 8);
    const e64 = await bytes(blob, e64Offset, e64Offset + 56);
    if (e64.getUint32(0, true) !== SIG_EOCD64) throw new Error('Archivo ZIP64 dañado.');
    count = u64(e64, 32);
    cdSize = u64(e64, 40);
    cdOffset = u64(e64, 48);
  }
  const cd = await bytes(blob, cdOffset, cdOffset + cdSize);
  const entries: ZipEntry[] = [];
  const utf8 = new TextDecoder('utf-8');
  let p = 0;
  for (let n = 0; n < count; n++) {
    if (cd.getUint32(p, true) !== SIG_CEN) throw new Error('Directorio del zip dañado.');
    const method = cd.getUint16(p + 10, true);
    const crc = cd.getUint32(p + 16, true);
    let compressedSize = cd.getUint32(p + 20, true);
    let size = cd.getUint32(p + 24, true);
    const nameLen = cd.getUint16(p + 28, true);
    const extraLen = cd.getUint16(p + 30, true);
    const commentLen = cd.getUint16(p + 32, true);
    let offset = cd.getUint32(p + 42, true);
    const name = utf8.decode(new Uint8Array(cd.buffer, cd.byteOffset + p + 46, nameLen)).normalize('NFC');
    // ZIP64 extra field: only the fields that are 0xFFFFFFFF in the header, in this order.
    let x = p + 46 + nameLen;
    const xEnd = x + extraLen;
    while (x + 4 <= xEnd) {
      const id = cd.getUint16(x, true);
      const len = cd.getUint16(x + 2, true);
      if (id === 0x0001) {
        let q = x + 4;
        if (size === MAX32) (size = u64(cd, q)), (q += 8);
        if (compressedSize === MAX32) (compressedSize = u64(cd, q)), (q += 8);
        if (offset === MAX32) offset = u64(cd, q);
      }
      x += 4 + len;
    }
    p += 46 + nameLen + extraLen + commentLen;
    const base = name.split('/').pop() ?? '';
    if (name.endsWith('/') || name.startsWith('__MACOSX/') || base.startsWith('._') || base === '.DS_Store' || base === 'Thumbs.db') continue;
    entries.push({ name, size, compressedSize, method, crc, offset });
  }
  return entries;
}

/** The entry's data as a File (name = last path segment). */
export async function zipEntryFile(blob: Blob, e: ZipEntry, type = ''): Promise<File> {
  const loc = await bytes(blob, e.offset, e.offset + 30);
  if (loc.getUint32(0, true) !== SIG_LOC) throw new Error(`Entrada del zip dañada: «${e.name}».`);
  const start = e.offset + 30 + loc.getUint16(26, true) + loc.getUint16(28, true);
  const raw = blob.slice(start, start + e.compressedSize);
  const name = e.name.split('/').pop()!;
  if (e.method === 0) return new File([raw], name, { type });
  if (e.method === 8) {
    if (typeof DecompressionStream === 'undefined') throw new Error('Este navegador no puede descomprimir entradas comprimidas del zip. Haz el zip sin compresión.');
    const out = await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).blob();
    return new File([out], name, { type });
  }
  throw new Error(`«${e.name}» usa una compresión de zip no compatible (método ${e.method}).`);
}

// ---------------------------------------------------------------- writing

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

export function crc32(data: Uint8Array, crc = 0): number {
  let c = ~crc >>> 0;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8);
  return ~c >>> 0;
}

const CHUNK = 8 * 1024 * 1024;
async function crcOfBlob(b: Blob, onBytes?: (n: number) => void): Promise<number> {
  let crc = 0;
  for (let pos = 0; pos < b.size; pos += CHUNK) {
    const part = new Uint8Array(await b.slice(pos, pos + CHUNK).arrayBuffer());
    crc = crc32(part, crc);
    onBytes?.(part.length);
  }
  return crc;
}

function dosDateTime(d: Date): [number, number] {
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = (Math.max(0, d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  return [time, date];
}

class Buf {
  private v: DataView;
  private p = 0;
  constructor(n: number) {
    this.v = new DataView(new ArrayBuffer(n));
  }
  u16(x: number) {
    this.v.setUint16(this.p, x, true);
    this.p += 2;
    return this;
  }
  u32(x: number) {
    this.v.setUint32(this.p, x >>> 0, true);
    this.p += 4;
    return this;
  }
  u64(x: number) {
    this.u32(x % 2 ** 32);
    return this.u32(Math.floor(x / 2 ** 32));
  }
  raw(b: Uint8Array) {
    new Uint8Array(this.v.buffer).set(b, this.p);
    this.p += b.length;
    return this;
  }
  get bytes(): Uint8Array<ArrayBuffer> {
    return new Uint8Array(this.v.buffer as ArrayBuffer);
  }
}

export interface ZipInput {
  /** Path inside the zip (use '/' for folders). */
  name: string;
  data: Blob;
}

/** Build a stored (uncompressed) zip. `onProgress` gets 0–1 during the CRC pass. */
export async function writeZip(files: ZipInput[], onProgress?: (p: number) => void, now = new Date()): Promise<Blob> {
  const total = files.reduce((s, f) => s + f.data.size, 0) || 1;
  let done = 0;
  const [time, date] = dosDateTime(now);
  const enc = new TextEncoder();
  const parts: BlobPart[] = [];
  const central: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  for (const f of files) {
    const name = enc.encode(f.name.normalize('NFC'));
    const size = f.data.size;
    const crc = await crcOfBlob(f.data, (n) => onProgress?.((done += n) / total));
    const big = size >= MAX32 || offset >= MAX32;
    // Local header: ZIP64 extra carries both sizes when needed.
    const locExtra = size >= MAX32 ? 20 : 0;
    const loc = new Buf(30 + name.length + locExtra)
      .u32(SIG_LOC)
      .u16(big ? 45 : 20)
      .u16(0x0800) // UTF-8 names
      .u16(0)
      .u16(time)
      .u16(date)
      .u32(crc)
      .u32(size >= MAX32 ? MAX32 : size)
      .u32(size >= MAX32 ? MAX32 : size)
      .u16(name.length)
      .u16(locExtra)
      .raw(name);
    if (locExtra) loc.u16(0x0001).u16(16).u64(size).u64(size);
    parts.push(loc.bytes, f.data);
    // Central header extra: sizes and/or offset when over 32 bits.
    const cenFields = (size >= MAX32 ? 2 : 0) + (offset >= MAX32 ? 1 : 0);
    const cenExtra = cenFields ? 4 + cenFields * 8 : 0;
    const cen = new Buf(46 + name.length + cenExtra)
      .u32(SIG_CEN)
      .u16(big ? 45 : 20)
      .u16(big ? 45 : 20)
      .u16(0x0800)
      .u16(0)
      .u16(time)
      .u16(date)
      .u32(crc)
      .u32(size >= MAX32 ? MAX32 : size)
      .u32(size >= MAX32 ? MAX32 : size)
      .u16(name.length)
      .u16(cenExtra)
      .u16(0)
      .u16(0)
      .u16(0)
      .u32(0)
      .u32(offset >= MAX32 ? MAX32 : offset)
      .raw(name);
    if (cenExtra) {
      cen.u16(0x0001).u16(cenFields * 8);
      if (size >= MAX32) cen.u64(size).u64(size);
      if (offset >= MAX32) cen.u64(offset);
    }
    central.push(cen.bytes);
    offset += loc.bytes.length + size;
  }
  const cdOffset = offset;
  const cdSize = central.reduce((s, c) => s + c.length, 0);
  parts.push(...central);
  const need64 = files.length >= 0xffff || cdOffset >= MAX32 || cdSize >= MAX32;
  if (need64) {
    const e64Offset = cdOffset + cdSize;
    parts.push(
      new Buf(56).u32(SIG_EOCD64).u64(44).u16(45).u16(45).u32(0).u32(0).u64(files.length).u64(files.length).u64(cdSize).u64(cdOffset).bytes,
      new Buf(20).u32(SIG_LOC64).u32(0).u64(e64Offset).u32(1).bytes,
    );
  }
  parts.push(
    new Buf(22)
      .u32(SIG_EOCD)
      .u16(0)
      .u16(0)
      .u16(need64 ? 0xffff : files.length)
      .u16(need64 ? 0xffff : files.length)
      .u32(need64 ? MAX32 : cdSize)
      .u32(need64 ? MAX32 : cdOffset)
      .u16(0).bytes,
  );
  onProgress?.(1);
  return new Blob(parts, { type: 'application/zip' });
}
