/**
 * Text mode for PDFs (pure): the text lines of each page (pdfNotes `groupLines`) reflowed into headings and
 * paragraphs, so the reader can pick any text size. Pictures and layout are left out (the page view has them).
 */
import type { Line } from './pdfNotes';

export type TextBlock = { kind: 'page'; page: number } | { kind: 'h' | 'p'; text: string; page: number };

/** The words of one line: runs joined, with a space where the PDF leaves a gap but no space character. */
export function lineText(l: Line, pageW: number, pageH: number): string {
  let s = '';
  let prevEnd = -1;
  for (const b of l.boxes) {
    const gap = prevEnd < 0 ? 0 : (b.x - prevEnd) * pageW;
    if (s && !/\s$/.test(s) && !/^\s/.test(b.str) && gap > b.h * pageH * 0.12) s += ' ';
    s += b.str;
    prevEnd = b.x + b.w;
  }
  return s.replace(/\s+/g, ' ').trim();
}

const quantile = (xs: number[], q: number, empty: number) => {
  if (!xs.length) return empty;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) * q)];
};
const median = (xs: number[]) => quantile(xs, 0.5, 12);

/** Joins a line onto a paragraph: a word broken with a hyphen at the line end is put back together. */
function join(a: string, b: string): string {
  if (/[a-záéíóúüñ]-$/i.test(a) && /^[a-záéíóúüñ]/.test(b)) return a.slice(0, -1) + b;
  return `${a} ${b}`;
}

/**
 * Pages → blocks. A line clearly bigger than the body text is a heading; a line starts a new paragraph after
 * a gap clearly larger than this PDF's normal line spacing (measured, since documents use 1, 1.15, 1.5 …);
 * lines that are only a page number are dropped.
 * `pages[i]` = the page's lines (fractions of the page) and its size in PDF points.
 */
export function reflow(pages: { lines: Line[]; w: number; h: number }[]): TextBlock[] {
  // body size: the most common size of lines with real sentences
  const sizes: number[] = [];
  for (const p of pages) for (const l of p.lines) if (lineText(l, p.w, p.h).length >= 25) sizes.push(l.h * p.h);
  const body = median(sizes.length ? sizes : pages.flatMap((p) => p.lines.map((l) => l.h * p.h)));
  // normal gap between two lines of one paragraph: a low quantile of the gaps between body lines
  // (paragraph breaks are the rarer, larger gaps)
  const gaps: number[] = [];
  for (const p of pages)
    for (let i = 1; i < p.lines.length; i++) {
      const a = p.lines[i - 1];
      const b = p.lines[i];
      const g = (b.y - (a.y + a.h)) * p.h;
      if (Math.abs(a.h * p.h - body) < body * 0.2 && Math.abs(b.h * p.h - body) < body * 0.2 && g > -body * 0.5 && g < body * 3) gaps.push(g);
    }
  const lineGap = quantile(gaps, 0.3, body * 0.2);
  const paraGap = lineGap + body * 0.45;

  const out: TextBlock[] = [];
  pages.forEach((p, page) => {
    // a paragraph cut off by the page end (no sentence end) goes on with the first line of this page
    const last = out[out.length - 1];
    const open = last && last.kind === 'p' && !/[.!?:;»”"…)\]]$/.test(last.text) ? last : null;
    out.push({ kind: 'page', page });
    let prevBottom: number | null = null;
    let cur: (TextBlock & { kind: 'h' | 'p' }) | null = null;
    let first = true;
    for (const l of p.lines) {
      const text = lineText(l, p.w, p.h);
      if (!text || /^\d{1,4}$/.test(text)) continue;
      const size = l.h * p.h;
      const kind = size > body * 1.2 ? 'h' : 'p';
      const gap = prevBottom === null ? Infinity : (l.y - prevBottom) * p.h;
      prevBottom = l.y + l.h;
      if (first && open && kind === 'p') {
        first = false;
        open.text = join(open.text, text);
        cur = open;
        continue;
      }
      first = false;
      if (cur && cur.kind === kind && gap < (kind === 'h' ? body * 0.8 : paraGap)) cur.text = join(cur.text, text);
      else out.push((cur = { kind, text, page }));
    }
  });
  return out;
}
