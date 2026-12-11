import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { downloadPack, fetchRemoteFile, listPacks, packsFromTree, validRepo, type TreeEntry } from '../src/lib/remote';
import { readZip, zipEntryFile } from '../src/lib/zip';

const blob = (path: string, size = 10, sha = `sha-${path}`): TreeEntry => ({ path, type: 'blob', sha, size });

describe('packsFromTree', () => {
  it('lists zips, joins complete split zips in order, skips the rest', () => {
    const packs = packsFromTree([
      blob('README.md'),
      blob('push-packs.py'),
      { path: 'Tema 2', type: 'tree', sha: 't' },
      blob('Tema 2/Big.zip.002', 5),
      blob('Tema 2/Big.zip.001', 90),
      blob('Tema 2/Small.zip', 7),
      blob('Gap.zip.001'),
      blob('Gap.zip.003'), // .002 missing: incomplete upload, not listed
      blob('NoFirst.zip.002'),
      blob('A.ZIP', 3),
      blob('notes.zip.txt'),
    ]);
    expect(packs.map((p) => p.path)).toEqual(['A.ZIP', 'Tema 2/Big.zip', 'Tema 2/Small.zip']);
    const big = packs[1];
    expect(big.name).toBe('Big.zip');
    expect(big.folder).toBe('Tema 2');
    expect(big.size).toBe(95);
    expect(big.parts.map((p) => p.path)).toEqual(['Tema 2/Big.zip.001', 'Tema 2/Big.zip.002']);
    expect(big.version).toBe('sha-Tema 2/Big.zip.001,sha-Tema 2/Big.zip.002');
    expect(packs[0].folder).toBe('');
  });

  it('a whole zip wins over leftover parts of the same name', () => {
    const packs = packsFromTree([blob('X.zip', 4), blob('X.zip.001', 2)]);
    expect(packs).toHaveLength(1);
    expect(packs[0].parts).toHaveLength(1);
  });

  it('folder packs: loose files per folder, split files joined, top-level files ignored', () => {
    const packs = packsFromTree([
      blob('README.md'),
      blob('Historia/Tema 4/Tema 4.mp4.001', 90),
      blob('Historia/Tema 4/Tema 4.mp4.002', 5),
      blob('Historia/Tema 4/Tema 4.m4b', 14),
      blob('Historia/Tema 4/Tema 4 - Guion.pdf', 1),
      blob('Historia/Tema 4/Tema 4.chapters.vtt', 1),
      blob('Historia/Tema 4/Tema 4.quiz.json', 1),
      blob('Historia/Tema 4/notes.txt', 1),
      blob('Historia/Only subs/x.vtt', 1), // no media or document: not a pack
      blob('Historia/Old.zip', 50),
    ]);
    expect(packs.map((p) => `${p.kind}:${p.path}`)).toEqual(['zip:Historia/Old.zip', 'folder:Historia/Tema 4']);
    const f = packs[1];
    expect(f.name).toBe('Tema 4');
    expect(f.folder).toBe('Historia');
    expect(f.files.map((x) => x.name)).toEqual(['Tema 4 - Guion.pdf', 'Tema 4.chapters.vtt', 'Tema 4.m4b', 'Tema 4.mp4', 'Tema 4.quiz.json']);
    const mp4 = f.files.find((x) => x.name === 'Tema 4.mp4')!;
    expect(mp4.size).toBe(95);
    expect(mp4.parts.map((p) => p.path)).toEqual(['Historia/Tema 4/Tema 4.mp4.001', 'Historia/Tema 4/Tema 4.mp4.002']);
    expect(f.size).toBe(112);
  });

  it('"X.zip" next to folder "X" is one pack: the folder, with the zip attached', () => {
    const packs = packsFromTree([
      blob('H/Tema 4/Tema 4.mp4', 30),
      blob('H/Tema 4.zip.001', 90),
      blob('H/Tema 4.zip.002', 10),
      blob('H/Other.zip', 5),
    ]);
    expect(packs.map((p) => `${p.kind}:${p.path}`)).toEqual(['zip:H/Other.zip', 'folder:H/Tema 4']);
    expect(packs[1].zip).toEqual({ name: 'Tema 4.zip', size: 100, parts: [expect.objectContaining({ path: 'H/Tema 4.zip.001' }), expect.objectContaining({ path: 'H/Tema 4.zip.002' })] });
    expect(packs[0].zip).toBeUndefined();
  });

  it('a Source subfolder belongs to its pack (any file type), not a pack of its own', () => {
    const packs = packsFromTree([
      blob('H/Tema 4/Tema 4.mp4', 30),
      blob('H/Tema 4/Source - Tema 4/Apuntes.pdf', 2),
      blob('H/Tema 4/Source - Tema 4/slide.png', 1),
      blob('H/Tema 4/Source - Tema 4/Tema 4 - Source (marked).pdf', 3),
      blob('H/Tema 4/Source - Tema 4/old.zip', 3),
    ]);
    expect(packs.map((p) => p.path)).toEqual(['H/Tema 4']);
    expect(packs[0].files.map((f) => `${f.sub}|${f.name}`)).toEqual([
      'Source - Tema 4|Apuntes.pdf',
      'Source - Tema 4|old.zip',
      'Source - Tema 4|slide.png',
      'Source - Tema 4|Tema 4 - Source (marked).pdf',
      '|Tema 4.mp4',
    ]);
  });

  it('validRepo', () => {
    expect(validRepo('House-of-Piety/Remote')).toBe(true);
    expect(validRepo(' a.b/c_d ')).toBe(true);
    expect(validRepo('Remote')).toBe(false);
    expect(validRepo('https://github.com/a/b')).toBe(false);
  });
});

// Live check against the real repo; runs only with REMOTE_TEST_TOKEN (and optionally REMOTE_TEST_REPO) set.
const token = process.env.REMOTE_TEST_TOKEN;
describe.skipIf(!token)('GitHub repo (live)', () => {
  const cfg = { repo: process.env.REMOTE_TEST_REPO ?? 'House-of-Piety/Remote', token: token! };
  const fixtureEntry = async (name: string) => {
    const zip = new File([readFileSync(new URL('./fixtures/study.zip', import.meta.url))], 'study.zip');
    const e = (await readZip(zip)).find((x) => x.name === name)!;
    return Buffer.from(await (await zipEntryFile(zip, e)).arrayBuffer());
  };

  it('lists the Sample folder pack and downloads one file of it byte-exact', async () => {
    const packs = await listPacks(cfg);
    const sample = packs.find((p) => p.kind === 'folder' && p.path === 'Sample');
    expect(sample).toBeDefined();
    expect(sample!.files.map((f) => f.name).sort()).toEqual(['sample.captions.vtt', 'sample.chapters.vtt', 'sample.m4b']);
    let last = 0;
    const m4b = await fetchRemoteFile(cfg, sample!.files.find((f) => f.name === 'sample.m4b')!, (p) => (last = p));
    expect(last).toBe(1);
    expect(m4b.type).toBe('audio/mp4');
    expect(Buffer.from(await m4b.arrayBuffer()).equals(await fixtureEntry('sample.m4b'))).toBe(true);
  });

  it('joins parts in order (the same blob twice → twice the bytes)', async () => {
    const sample = (await listPacks(cfg)).find((p) => p.path === 'Sample')!;
    const f = sample.files.find((x) => x.name === 'sample.m4b')!;
    const two = { ...sample, kind: 'zip' as const, name: 'two.bin', size: f.size * 2, parts: [f.parts[0], f.parts[0]] };
    const file = await downloadPack(cfg, two);
    const one = await fixtureEntry('sample.m4b');
    expect(Buffer.from(await file.arrayBuffer()).equals(Buffer.concat([one, one]))).toBe(true);
  });

  it('a bad token gives a clear message', async () => {
    await expect(listPacks({ ...cfg, token: 'nope' })).rejects.toThrow(/no ha aceptado el token/);
  });
});
