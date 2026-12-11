/** Study packs as .zip: open (media + sidecars inside a zip) and save (Save as zip). */
import { baseOf, extOf, isIOS, isJunkName, isMediaName, isSourceFolder, typeForName, type MediaItem, type NamedFile } from './media';
import { readZip, writeZip, zipEntryFile, type ZipInput } from './zip';

export const isZipName = (name: string) => extOf(name) === 'zip';

/** Entry path inside the zip → wanted? Media, sidecars, documents, and everything in a Source folder. */
const wanted = (path: string) => {
  const name = path.split('/').pop() ?? '';
  if (isJunkName(name) || /(^|\/)__MACOSX\//.test(path)) return false;
  return isMediaName(name) || /\.(vtt|quiz\.json|pdf|html?)$/i.test(name) || isSourceFolder(path.split('/').slice(0, -1).join('/'));
};

/**
 * The media and sidecar files inside a zip, as NamedFiles. Nothing is unpacked
 * until `get()` is called. Folder = the zip's name (plus any folder inside it),
 * so a zip shows up as its own group in the library.
 */
export async function namedFromZip(zip: Blob & { name: string }, folder = ''): Promise<NamedFile[]> {
  const entries = await readZip(zip);
  const zipFolder = [folder, baseOf(zip.name)].filter(Boolean).join('/');
  return entries
    .filter((e) => wanted(e.name))
    .map((e) => {
      const parts = e.name.split('/');
      const name = parts.pop()!;
      const type = typeForName(name);
      return {
        name,
        folder: [zipFolder, ...parts].filter(Boolean).join('/'),
        size: e.size,
        get: () => zipEntryFile(zip, e, type),
      };
    });
}

/** Files of a media item (media + sidecars), named as they should sit in a zip. */
async function itemFiles(item: MediaItem): Promise<ZipInput[]> {
  const out: ZipInput[] = [{ name: item.name, data: await item.getFile() }];
  const base = baseOf(item.name);
  const side: [(() => Promise<File>) | undefined, string][] = [
    [item.getChaptersVtt, '.chapters.vtt'],
    [item.getCaptionsVtt, '.captions.vtt'],
    [item.getQuizJson, '.quiz.json'],
  ];
  for (const [get, suffix] of side) if (get) out.push({ name: base + suffix, data: await get() });
  if (item.getPdf) {
    const pdf = await item.getPdf();
    out.push({ name: pdf.name || `${base}.pdf`, data: pdf }); // keeps "… - Guion.pdf" as it was named
  }
  return out;
}

/**
 * A whole pack (every media file with its sidecars, plus its documents and source files) →
 * "<pack>.zip", stored. Files of the pack folder sit at the top; a Source subfolder stays a subfolder.
 */
export async function zipPack(name: string, packFolder: string, media: MediaItem[], docs: NamedFile[], onProgress?: (p: number) => void): Promise<File> {
  const files: ZipInput[] = [];
  const seen = new Set<string>();
  const sub = (folder: string) => (packFolder && folder.startsWith(packFolder + '/') ? folder.slice(packFolder.length + 1) + '/' : '');
  const add = (f: ZipInput) => {
    const k = f.name.normalize('NFC').toLowerCase();
    if (!seen.has(k)) (seen.add(k), files.push(f));
  };
  for (const m of media) for (const f of await itemFiles(m)) add({ ...f, name: sub(m.folder) + f.name });
  for (const d of docs) add({ name: sub(d.folder) + d.name, data: await d.get() });
  const blob = await writeZip(files, onProgress);
  return new File([blob], `${name.split('/').pop() || 'pack'}.zip`, { type: 'application/zip' });
}

/** "book.mp4" + sidecars → "book.zip" (stored, no compression). */
export async function zipItem(item: MediaItem, onProgress?: (p: number) => void): Promise<File> {
  const blob = await writeZip(await itemFiles(item), onProgress);
  return new File([blob], `${baseOf(item.name)}.zip`, { type: 'application/zip' });
}

interface SaveHandle {
  createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }>;
}
type SavePicker = (o: { suggestedName: string; types?: { description: string; accept: Record<string, string[]> }[] }) => Promise<SaveHandle>;

export type SaveResult = 'saved' | 'shared' | 'downloaded' | 'cancelled';

/**
 * Save a file to the device:
 *  - PC Chrome/Edge: "Save as" dialog (showSaveFilePicker).
 *  - Phones: share sheet (iPhone: "Save to Files"; Android: Files / Drive…).
 *  - Otherwise: an ordinary download.
 */
export async function saveFile(file: File): Promise<SaveResult> {
  const picker = (window as unknown as { showSaveFilePicker?: SavePicker }).showSaveFilePicker;
  const touch = isIOS() || /Android/i.test(navigator.userAgent);
  try {
    if (picker && !touch) {
      const h = await picker({ suggestedName: file.name, types: [{ description: 'Archivo zip', accept: { 'application/zip': ['.zip'] } }] });
      const w = await h.createWritable();
      await w.write(file);
      await w.close();
      return 'saved';
    }
    if (touch && navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: file.name });
      return 'shared';
    }
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    throw e;
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return 'downloaded';
}
