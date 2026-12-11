import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { crc32, readZip, writeZip, zipEntryFile } from '../src/lib/zip';
import { namedFromZip } from '../src/lib/zipMedia';
import { groupFiles } from '../src/lib/media';

const fx = (n: string) => readFileSync(new URL(`./fixtures/${n}`, import.meta.url));
const asFile = (n: string) => new File([fx(n)], n);
const same = async (a: Blob, b: Uint8Array) => expect(Buffer.from(await a.arrayBuffer()).equals(Buffer.from(b))).toBe(true);

describe('crc32', () => {
  it('matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(new Uint8Array())).toBe(0);
  });
});

describe('readZip (zips written by Python zipfile)', () => {
  it('stored study pack: entries are byte-identical slices', async () => {
    const zip = asFile('study.zip');
    const entries = await readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(['sample.m4b', 'sample.chapters.vtt', 'sample.captions.vtt']);
    for (const e of entries) {
      expect(e.method).toBe(0);
      await same(await zipEntryFile(zip, e), fx(e.name));
    }
  });

  it('deflated + ZIP64 headers + folder + UTF-8 names; junk skipped', async () => {
    const zip = asFile('mixed.zip');
    const entries = await readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(['Tema 1/Diseño — 1.mp3', 'Tema 1/Diseño — 1.chapters.vtt', 'Tema 1/Diseño — 1.captions.vtt']);
    expect(entries[0].method).toBe(8);
    const src = ['sample.mp3', 'sample.chapters.vtt', 'sample.captions.vtt'];
    for (let i = 0; i < 3; i++) {
      const f = await zipEntryFile(zip, entries[i]);
      expect(f.name).toBe(entries[i].name.split('/').pop());
      expect(f.size).toBe(entries[i].size);
      await same(f, fx(src[i]));
    }
  });

  it('rejects a file that is not a zip', async () => {
    await expect(readZip(asFile('sample.mp3'))).rejects.toThrow('No es un archivo zip');
  });
});

describe('namedFromZip → groupFiles', () => {
  it('a study zip becomes one media item with its sidecars, grouped under the zip name', async () => {
    const zip = new File([fx('mixed.zip')], 'Pack.zip');
    const items = groupFiles(await namedFromZip(zip));
    expect(items).toHaveLength(1);
    expect(items[0].name).toBe('Diseño — 1.mp3');
    expect(items[0].folder).toBe('Pack/Tema 1');
    expect(items[0].getChaptersVtt).toBeDefined();
    expect(items[0].getCaptionsVtt).toBeDefined();
    const media = await items[0].getFile();
    expect(media.type).toBe('audio/mpeg');
    await same(media, fx('sample.mp3'));
  });
});

describe('writeZip', () => {
  it('round-trips (stored, UTF-8 names, CRC in headers)', async () => {
    const inputs = [
      { name: 'Diseño — 1.m4b', data: new Blob([fx('sample.m4b')]) },
      { name: 'Diseño — 1.chapters.vtt', data: new Blob([fx('sample.chapters.vtt')]) },
      { name: 'empty.quiz.json', data: new Blob([]) },
    ];
    let last = 0;
    const zip = await writeZip(inputs, (p) => (last = p), new Date(2026, 11, 3, 10, 0, 0));
    expect(last).toBe(1);
    const entries = await readZip(zip);
    expect(entries.map((e) => e.name)).toEqual(inputs.map((i) => i.name));
    for (let i = 0; i < inputs.length; i++) {
      const data = new Uint8Array(await inputs[i].data.arrayBuffer());
      expect(entries[i].method).toBe(0);
      expect(entries[i].crc).toBe(crc32(data));
      await same(await zipEntryFile(zip, entries[i]), data);
    }
  });
});

describe('read-along PDF sidecar', () => {
  const nf = (name: string, folder = '') => ({ name, folder, size: 1, get: async () => new File(['x'], name) });
  it('<name>.pdf attaches to the media with the same base name (case-insensitive, same folder)', () => {
    const items = groupFiles([nf('Tema 1.mp4'), nf('tema 1.PDF'), nf('Tema 2.m4b'), nf('Tema 2.pdf', 'other')]);
    expect(items.find((i) => i.name === 'Tema 1.mp4')?.getPdf).toBeDefined();
    expect(items.find((i) => i.name === 'Tema 2.m4b')?.getPdf).toBeUndefined();
  });
  it('travels through a zip written by Save as zip', async () => {
    const zip = await writeZip([
      { name: 'Tema 1.m4b', data: new Blob([fx('sample.m4b')]) },
      { name: 'Tema 1.pdf', data: new Blob(['%PDF-1.4 test']) },
    ]);
    const items = groupFiles(await namedFromZip(new File([zip], 'Pack.zip')));
    expect(items).toHaveLength(1);
    const pdf = await items[0].getPdf!();
    expect(pdf.type).toBe('application/pdf');
    expect(await pdf.text()).toBe('%PDF-1.4 test');
  });
});

describe('read-along PDF names', () => {
  const nf = (name: string, folder = 'P') => ({ name, folder, size: 1, get: async () => new File(['x'], name) });
  it('"<name> - Guion.pdf" attaches to both the MP4 and the M4B of <name>', () => {
    const items = groupFiles([nf('Tema 4.mp4'), nf('Tema 4.m4b'), nf('Tema 4 - Guion.pdf')]);
    expect(items.map((i) => !!i.getPdf)).toEqual([true, true]);
  });
  it('the longest matching media name wins; an exact name wins over a suffixed one', () => {
    const files = [nf('Tema 4.mp4'), nf('Tema 4 - Parte 2.mp4'), nf('Tema 4 - Parte 2 - Guion.pdf'), nf('Tema 4.pdf'), nf('Tema 4 - Notas.pdf')];
    const items = groupFiles(files);
    const pdfName = async (n: string) => (await items.find((i) => i.name === n)!.getPdf!()).name;
    return Promise.all([
      expect(pdfName('Tema 4.mp4')).resolves.toBe('Tema 4.pdf'),
      expect(pdfName('Tema 4 - Parte 2.mp4')).resolves.toBe('Tema 4 - Parte 2 - Guion.pdf'),
    ]);
  });
  it('a PDF that only shares the start of a word does not attach ("Tema 40")', () => {
    expect(groupFiles([nf('Tema 4.mp4'), nf('Tema 40.pdf')])[0].getPdf).toBeUndefined();
  });
});

describe('Source subfolder', () => {
  it('sourceOf: "Source - <pack>", "<pack> - Source", "Fuentes" belong to the folder above', async () => {
    const { sourceOf } = await import('../src/lib/media');
    expect(sourceOf('H/Tema 4/Source - Tema 4')).toEqual({ pack: 'H/Tema 4', source: true });
    expect(sourceOf('H/Tema 4/Tema 4 - Source/imgs')).toEqual({ pack: 'H/Tema 4', source: true });
    expect(sourceOf('Tema 4/Fuentes')).toEqual({ pack: 'Tema 4', source: true });
    expect(sourceOf('H/Resources')).toEqual({ pack: 'H/Resources', source: false });
    expect(sourceOf('H/Opensource talk')).toEqual({ pack: 'H/Opensource talk', source: false });
  });
  it('a zip with a Source folder: media and documents at the top, every Source file kept as a document', async () => {
    const { docsFrom } = await import('../src/lib/media');
    const zip = await writeZip([
      { name: 'Tema 4.m4b', data: new Blob([fx('sample.m4b')]) },
      { name: 'Tema 4 - Guion.pdf', data: new Blob(['%PDF']) },
      { name: 'Source - Tema 4/Apuntes.pdf', data: new Blob(['%PDF a']) },
      { name: 'Source - Tema 4/slide 1.png', data: new Blob(['png']) },
      { name: 'Source - Tema 4/notes.docx', data: new Blob(['docx']) },
      { name: 'Source - Tema 4/.DS_Store', data: new Blob(['x']) },
      { name: 'other/junk.docx', data: new Blob(['no']) },
    ]);
    const files = await namedFromZip(new File([zip], 'Tema 4.zip'));
    const items = groupFiles(files);
    expect(items).toHaveLength(1);
    expect((await items[0].getPdf!()).name).toBe('Tema 4 - Guion.pdf'); // the source PDF is not the read-along text
    const docs = docsFrom(files);
    expect(docs.map((d) => `${d.folder}|${d.name}`).sort()).toEqual([
      'Tema 4/Source - Tema 4|Apuntes.pdf',
      'Tema 4/Source - Tema 4|notes.docx',
      'Tema 4/Source - Tema 4|slide 1.png',
      'Tema 4|Tema 4 - Guion.pdf',
    ]);
    expect((await docs.find((d) => d.name === 'slide 1.png')!.get()).type).toBe('image/png');
  });
});
