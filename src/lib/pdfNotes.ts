/**
 * PDF bookmarks and annotations (highlight, underline, notes), stored on the device only
 * (IndexedDB `kv`, key `pdfNotes:<file name>|<size>`), so the same PDF keeps its notes whether it is
 * opened beside the player (read along) or on its own, and wherever it came from (zip, kept, online).
 *
 * Coordinates are fractions of the page (0–1, from the top-left), so marks stay in place at any zoom.
 * The geometry helpers here are pure (tested in tests/pdfNotes.test.ts).
 */
import { kvGet, kvSet } from './idb';

/** [x, y, w, h] as fractions of the page width / height. */
export type Rect = [number, number, number, number];

export type MarkKind = 'highlight' | 'underline' | 'note';

export interface Mark {
  id: string;
  page: number;
  kind: MarkKind;
  color: string;
  /** Highlight / underline: one rect per line. Note: a single point-sized rect (x, y = the pin). */
  rects: Rect[];
  /** Text of the note (optional on highlights and underlines). */
  text?: string;
  /** The words covered, when the mark snapped to the PDF's text (shown in the list). */
  quote?: string;
  at: number;
}

export interface Bookmark {
  page: number;
  at: number;
}

export interface PdfNotes {
  v: 1;
  bookmarks: Bookmark[];
  marks: Mark[];
}

export const COLORS = ['#ffd84d', '#7ee08a', '#ff8fb8', '#7fc4ff'] as const;

export const emptyNotes = (): PdfNotes => ({ v: 1, bookmarks: [], marks: [] });

/** Storage key of a PDF: its file name (NFC, lower case) and size, like the resume key. */
export function notesKey(file: { name: string; size: number }): string {
  return `pdfNotes:${file.name.normalize('NFC').toLowerCase()}|${file.size}`;
}

export async function loadNotes(key: string): Promise<PdfNotes> {
  try {
    const n = await kvGet<PdfNotes>(key);
    if (n && Array.isArray(n.marks) && Array.isArray(n.bookmarks)) return n;
  } catch {
    /* no IndexedDB (private mode): notes just aren't kept */
  }
  return emptyNotes();
}

export async function saveNotes(key: string, notes: PdfNotes): Promise<void> {
  await kvSet(key, notes);
}

export function toggleBookmark(n: PdfNotes, page: number, now = Date.now()): PdfNotes {
  const has = n.bookmarks.some((b) => b.page === page);
  const bookmarks = has ? n.bookmarks.filter((b) => b.page !== page) : [...n.bookmarks, { page, at: now }];
  return { ...n, bookmarks: bookmarks.sort((a, b) => a.page - b.page) };
}

// ---------------------------------------------------------------- text geometry

/** A run of text on the page (from pdf.js getTextContent), its box as page fractions. */
export interface TextBox {
  x: number;
  y: number;
  w: number;
  h: number;
  str: string;
}

/** A line of text: boxes whose vertical middles are close, merged left to right. */
export interface Line {
  x0: number;
  x1: number;
  y: number;
  h: number;
  boxes: TextBox[];
}

/** Groups text boxes into lines (same baseline band), top to bottom. */
export function groupLines(boxes: TextBox[]): Line[] {
  const sorted = boxes.filter((b) => b.w > 0 && b.h > 0 && b.str.trim()).sort((a, b) => a.y + a.h / 2 - (b.y + b.h / 2));
  const lines: Line[] = [];
  for (const b of sorted) {
    const mid = b.y + b.h / 2;
    // same band, and not across a column gap (runs of one line touch or nearly touch)
    const gap = Math.max(b.h, 0.01) * 2;
    const line = lines.find(
      (l) => Math.abs(l.y + l.h / 2 - mid) < Math.min(l.h, b.h) * 0.5 && b.x <= l.x1 + gap && b.x + b.w >= l.x0 - gap,
    );
    if (line) {
      const y0 = Math.min(line.y, b.y);
      const y1 = Math.max(line.y + line.h, b.y + b.h);
      line.x0 = Math.min(line.x0, b.x);
      line.x1 = Math.max(line.x1, b.x + b.w);
      line.y = y0;
      line.h = y1 - y0;
      line.boxes.push(b);
    } else {
      lines.push({ x0: b.x, x1: b.x + b.w, y: b.y, h: b.h, boxes: [b] });
    }
  }
  for (const l of lines) l.boxes.sort((a, b) => a.x - b.x);
  return lines.sort((a, b) => a.y - b.y);
}

/** Lines in the same column as x (their horizontal extent includes it, with a little slack). */
function inColumn(lines: Line[], xa: number, xb: number): Line[] {
  const lo = Math.min(xa, xb);
  const hi = Math.max(xa, xb);
  return lines.filter((l) => l.x1 >= lo - 0.02 && l.x0 <= hi + 0.02);
}

/**
 * The rects a drag from `a` to `b` covers, like a text selection: the first line from the start point
 * to its end, whole lines in between, the last line from its start to the end point. One line: just
 * between the two points. If the drag doesn't touch any text (a picture, a scanned page), the dragged
 * rectangle itself. Also returns the words covered.
 */
export function selectionRects(lines: Line[], a: { x: number; y: number }, b: { x: number; y: number }): { rects: Rect[]; quote: string } {
  const [s, e] = a.y <= b.y ? [a, b] : [b, a];
  const box: Rect = [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(a.x - b.x), Math.abs(a.y - b.y)];
  const hit = inColumn(lines, a.x, b.x).filter((l) => l.y + l.h >= s.y - 0.004 && l.y <= e.y + 0.004);
  if (!hit.length) return { rects: box[2] > 0.005 && box[3] > 0.003 ? [box] : [], quote: '' };
  const rects: Rect[] = [];
  const words: string[] = [];
  hit.forEach((l, i) => {
    let x0 = l.x0;
    let x1 = l.x1;
    if (hit.length === 1) {
      x0 = Math.max(l.x0, Math.min(a.x, b.x));
      x1 = Math.min(l.x1, Math.max(a.x, b.x));
    } else if (i === 0) x0 = Math.max(l.x0, s.x);
    else if (i === hit.length - 1) x1 = Math.min(l.x1, e.x);
    if (x1 - x0 < 0.003) return;
    rects.push([x0, l.y, x1 - x0, l.h]);
    words.push(
      l.boxes
        .filter((bx) => bx.x + bx.w > x0 && bx.x < x1)
        .map((bx) => bx.str)
        .join(' '),
    );
  });
  return { rects, quote: words.join(' ').replace(/\s+/g, ' ').trim() };
}
