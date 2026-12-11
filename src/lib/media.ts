/** Media items, file-type support and sidecar matching. */

export type MediaKind = 'audio' | 'video';

export interface MediaItem {
  /** Stable id for this session (folder path + name). */
  id: string;
  name: string;
  folder: string;
  size: number;
  kind: MediaKind;
  ext: string;
  getFile: () => Promise<File>;
  getChaptersVtt?: () => Promise<File>;
  getCaptionsVtt?: () => Promise<File>;
  /** `<name>.quiz.json` sidecar (docs/QUIZ.md). */
  getQuizJson?: () => Promise<File>;
  /** `<name>.pdf` sidecar: the narrated text, shown in the read-along panel. */
  getPdf?: () => Promise<File>;
  /** Set when the item comes from app storage ("Keep in app"). */
  importedId?: string;
}

export const AUDIO_EXTS = ['m4b', 'm4a', 'mp3', 'aac', 'wav', 'ogg', 'oga', 'opus', 'flac'];
export const VIDEO_EXTS = ['mp4', 'm4v', 'mov', 'webm', 'mkv', 'ogv'];
export const MEDIA_EXTS = [...AUDIO_EXTS, ...VIDEO_EXTS];

/** `accept` for file inputs: media plus .vtt, .quiz.json and .pdf sidecars. */
export const FILE_ACCEPT = [
  'audio/*',
  'video/*',
  ...MEDIA_EXTS.map((e) => '.' + e),
  '.vtt',
  'text/vtt',
  '.json',
  'application/json',
  '.pdf',
  'application/pdf',
  '.html',
  'text/html',
  '.zip',
  'application/zip',
  'application/x-zip-compressed',
].join(',');

const MIME: Record<string, string> = {
  m4b: 'audio/mp4',
  m4a: 'audio/mp4',
  mp3: 'audio/mpeg',
  aac: 'audio/aac',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
  oga: 'audio/ogg',
  opus: 'audio/ogg; codecs=opus',
  flac: 'audio/flac',
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  ogv: 'video/ogg',
};

export function extOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

/** "book.chapters.vtt" → "book"; "book.m4b" → "book". */
export function baseOf(name: string): string {
  const lower = name.normalize('NFC');
  for (const suffix of ['.chapters.vtt', '.captions.vtt', '.subtitles.vtt', '.quiz.json']) {
    if (lower.toLowerCase().endsWith(suffix)) return lower.slice(0, -suffix.length);
  }
  const i = lower.lastIndexOf('.');
  return i < 0 ? lower : lower.slice(0, i);
}

export function isMediaName(name: string) {
  return MEDIA_EXTS.includes(extOf(name));
}

export function kindOf(name: string): MediaKind {
  return AUDIO_EXTS.includes(extOf(name)) ? 'audio' : 'video';
}

export function mimeOf(name: string): string {
  return MIME[extOf(name)] ?? '';
}

export function isIOS(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

let probe: HTMLVideoElement | null = null;
/** Returns null when the browser can probably play the file, otherwise a plain explanation. */
export function playabilityProblem(name: string): string | null {
  const ext = extOf(name);
  if (typeof document === 'undefined') return null;
  const ios = isIOS();
  const label = ext.toUpperCase() || 'este tipo de archivo';
  if (ios && ['mkv', 'webm', 'ogg', 'oga', 'ogv', 'opus'].includes(ext)) return `El iPhone no puede reproducir archivos ${label}.`;
  const mime = mimeOf(name);
  if (!mime) return `Tipo de archivo desconocido (${label}).`;
  probe ??= document.createElement('video');
  if (probe.canPlayType(mime) === '') {
    // Chrome plays many MKV files even though canPlayType says no; let it try.
    if (ext === 'mkv' && !ios) return null;
    return `${ios ? 'El iPhone' : 'Este navegador'} no puede reproducir archivos ${label}.`;
  }
  return null;
}

export interface NamedFile {
  name: string;
  /** Folder path relative to the picked folder ('' for the root). */
  folder: string;
  size: number;
  get: () => Promise<File>;
}

/** Group media with their `<name>.chapters.vtt` / `<name>.captions.vtt` / `<name>.quiz.json` / `<name>.pdf` sidecars (same folder, same base). */
export function groupFiles(files: NamedFile[]): MediaItem[] {
  const key = (folder: string, base: string) => `${folder}\u0000${base.toLowerCase()}`;
  const chapters = new Map<string, NamedFile>();
  const captions = new Map<string, NamedFile>();
  const quizzes = new Map<string, NamedFile>();
  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith('.quiz.json')) quizzes.set(key(f.folder, baseOf(f.name)), f);
    else if (lower.endsWith('.chapters.vtt')) chapters.set(key(f.folder, baseOf(f.name)), f);
    else if (lower.endsWith('.captions.vtt') || lower.endsWith('.subtitles.vtt')) captions.set(key(f.folder, baseOf(f.name)), f);
  }
  // A plain "<name>.vtt" counts as captions if nothing more specific exists.
  for (const f of files) {
    const lower = f.name.toLowerCase();
    if (lower.endsWith('.vtt') && !lower.endsWith('.chapters.vtt') && !lower.endsWith('.captions.vtt') && !lower.endsWith('.subtitles.vtt')) {
      const k = key(f.folder, baseOf(f.name));
      if (!captions.has(k)) captions.set(k, f);
    }
  }
  const pdfs = matchPdfs(files);
  const items: MediaItem[] = [];
  for (const f of files) {
    if (!isMediaName(f.name)) continue;
    const k = key(f.folder, baseOf(f.name));
    const ch = chapters.get(k);
    const cap = captions.get(k);
    const quiz = quizzes.get(k);
    const pdf = pdfs.get(f);
    items.push({
      id: `${f.folder}/${f.name}`,
      name: f.name,
      folder: f.folder,
      size: f.size,
      kind: kindOf(f.name),
      ext: extOf(f.name),
      getFile: f.get,
      getChaptersVtt: ch?.get,
      getCaptionsVtt: cap?.get,
      getQuizJson: quiz?.get,
      getPdf: pdf?.get,
    });
  }
  return items.sort((a, b) => a.folder.localeCompare(b.folder) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export function namedFromFiles(list: Iterable<File>, folder = ''): NamedFile[] {
  return [...list].map((f) => ({
    name: f.name,
    folder: (f as File & { webkitRelativePath?: string }).webkitRelativePath?.split('/').slice(0, -1).join('/') || folder,
    size: f.size,
    get: async () => f,
  }));
}

export function fromFileList(list: Iterable<File>, folder = ''): MediaItem[] {
  return groupFiles(namedFromFiles(list, folder));
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return '?';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < u.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0).replace('.', ',')} ${u[i]}`; // Spanish decimal comma
}

export const isQuizName = (name: string) => name.toLowerCase().endsWith('.quiz.json');
export const isPdfName = (name: string) => extOf(name) === 'pdf';
export const isHtmlName = (name: string) => /\.html?$/i.test(name);
/** Files shown on their own in a pack (besides the media): the read-along PDF and practice pages. */
export const isDocName = (name: string) => isPdfName(name) || isHtmlName(name);

/**
 * A pack's source material sits in a subfolder named "Source - <pack>" (also "Source", "Sources",
 * "<pack> - Source", "Fuentes"…). `sourceOf("Historia/Tema 4/Source - Tema 4/x")` →
 * `{ pack: "Historia/Tema 4", source: true }`; any other folder is its own pack.
 */
const SOURCE_DIR = /^(sources?|fuentes?)\b|\b(sources?|fuentes?)$/i;
export function sourceOf(folder: string): { pack: string; source: boolean } {
  const parts = folder.split('/');
  for (let i = parts.length - 1; i >= 0; i--) {
    if (SOURCE_DIR.test(parts[i].trim())) return { pack: parts.slice(0, i).join('/'), source: true };
  }
  return { pack: folder, source: false };
}
export const isSourceFolder = (folder: string) => sourceOf(folder).source;

/** Pack files besides audio/video and their sidecars: documents, and anything in a Source folder. */
export const isPackDoc = (f: Pick<NamedFile, 'name' | 'folder'>) =>
  !isMediaName(f.name) && (isDocName(f.name) || (isSourceFolder(f.folder) && !/\.(vtt|quiz\.json)$/i.test(f.name) && !isJunkName(f.name)));
export const docsFrom = (files: NamedFile[]) => files.filter(isPackDoc);
export const isJunkName = (name: string) => /^(\._|\.DS_Store$|Thumbs\.db$|desktop\.ini$)/i.test(name);

/** What a file is, in words, for the detail line ("PDF", "Image", "Word document"…). */
export function kindLabel(name: string): string {
  const e = extOf(name);
  if (e === 'pdf') return 'PDF';
  if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'svg', 'bmp'].includes(e)) return 'Imagen';
  if (['doc', 'docx', 'odt', 'rtf'].includes(e)) return 'Documento de Word';
  if (['ppt', 'pptx', 'odp', 'key'].includes(e)) return 'Diapositivas';
  if (['xls', 'xlsx', 'ods', 'csv'].includes(e)) return 'Hoja de cálculo';
  if (['txt', 'md'].includes(e)) return 'Texto';
  if (['html', 'htm'].includes(e)) return 'Página web';
  if (MEDIA_EXTS.includes(e)) return e.toUpperCase();
  return e ? 'Archivo ' + e.toUpperCase() : 'Archivo';
}
export const isImageName = (name: string) => /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name);
export const isTextName = (name: string) => /\.(txt|md|csv)$/i.test(name);

/**
 * The read-along PDF of each media file: same folder, and the PDF's name is the media's base name,
 * or starts with it followed by a separator ("Tema 4.pdf", "Tema 4 - Guion.pdf", "Tema 4.text.pdf").
 * The longest matching media name wins, so "Tema 4 - Parte 2 - Guion.pdf" goes to "Tema 4 - Parte 2",
 * not "Tema 4"; an exact name wins over a longer one. Audio and video of the same name share it.
 */
export function matchPdfs(files: NamedFile[]): Map<NamedFile, NamedFile> {
  const out = new Map<NamedFile, NamedFile>();
  const media = files.filter((f) => isMediaName(f.name));
  const best = new Map<string, { pdf: NamedFile; exact: boolean }>(); // folder + media base → pdf
  for (const pdf of files.filter((f) => isPdfName(f.name))) {
    const b = baseOf(pdf.name).toLowerCase();
    let pick: string | null = null;
    for (const m of media) {
      if (m.folder !== pdf.folder) continue;
      const mb = baseOf(m.name).toLowerCase();
      if (b === mb || (b.startsWith(mb) && /^[\s._\-(]/.test(b.slice(mb.length)))) {
        if (pick === null || mb.length > pick.length) pick = mb;
      }
    }
    if (pick === null) continue;
    const k = `${pdf.folder}\u0000${pick}`;
    const exact = b === pick;
    const had = best.get(k);
    if (!had || (exact && !had.exact)) best.set(k, { pdf, exact });
  }
  for (const m of media) {
    const hit = best.get(`${m.folder}\u0000${baseOf(m.name).toLowerCase()}`);
    if (hit) out.set(m, hit.pdf);
  }
  return out;
}

const OTHER_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  html: 'text/html',
  htm: 'text/html',
  vtt: 'text/vtt',
  json: 'application/json',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
  txt: 'text/plain',
  md: 'text/markdown',
  csv: 'text/csv',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
};
/** MIME type for any file name (media, sidecars, documents, source files). */
export const typeForName = (name: string) => mimeOf(name) || OTHER_TYPES[extOf(name)] || 'application/octet-stream';
