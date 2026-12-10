import { describe, expect, it } from 'vitest';
import { emptyNotes, groupLines, notesKey, selectionRects, toggleBookmark, type TextBox } from '../src/lib/pdfNotes';

// A page with two columns of text: three lines on the left, one on the right.
const box = (x: number, y: number, w: number, str: string, h = 0.02): TextBox => ({ x, y, w, h, str });
const boxes: TextBox[] = [
  box(0.1, 0.1, 0.15, 'Primera'),
  box(0.26, 0.101, 0.14, 'línea aquí'),
  box(0.1, 0.13, 0.3, 'Segunda línea entera'),
  box(0.1, 0.16, 0.2, 'Tercera línea'),
  box(0.6, 0.1, 0.3, 'Otra columna'),
  box(0.1, 0.5, 0.0, ''), // empty runs are ignored
];

describe('pdf notes', () => {
  it('keys a PDF by NFC lower-case name and size', () => {
    expect(notesKey({ name: 'Tema 3.PDF', size: 12 })).toBe('pdfNotes:tema 3.pdf|12');
    expect(notesKey({ name: 'Diseño.pdf'.normalize('NFD'), size: 1 })).toBe(notesKey({ name: 'Diseño.pdf', size: 1 }));
  });

  it('toggles bookmarks and keeps them in page order', () => {
    let n = toggleBookmark(emptyNotes(), 5, 1);
    n = toggleBookmark(n, 2, 2);
    expect(n.bookmarks.map((b) => b.page)).toEqual([2, 5]);
    n = toggleBookmark(n, 5, 3);
    expect(n.bookmarks.map((b) => b.page)).toEqual([2]);
  });

  it('groups text runs into lines, merging runs on the same baseline', () => {
    const lines = groupLines(boxes);
    expect(lines).toHaveLength(4);
    expect(lines[0].x0).toBeCloseTo(0.1);
    expect(lines[0].x1).toBeCloseTo(0.4);
    expect(lines[0].boxes.map((b) => b.str)).toEqual(['Primera', 'línea aquí']);
  });

  it('selects part of one line between the two points', () => {
    const { rects, quote } = selectionRects(groupLines(boxes), { x: 0.12, y: 0.11 }, { x: 0.3, y: 0.11 });
    expect(rects).toHaveLength(1);
    expect(rects[0][0]).toBeCloseTo(0.12);
    expect(rects[0][0] + rects[0][2]).toBeCloseTo(0.3);
    expect(quote).toBe('Primera línea aquí');
  });

  it('selects across lines like a text selection, in one column only', () => {
    const { rects, quote } = selectionRects(groupLines(boxes), { x: 0.2, y: 0.11 }, { x: 0.18, y: 0.17 });
    expect(rects).toHaveLength(3);
    expect(rects[0][0]).toBeCloseTo(0.2); // first line from the start point
    expect(rects[1][0]).toBeCloseTo(0.1); // middle line whole
    expect(rects[1][2]).toBeCloseTo(0.3);
    expect(rects[2][0] + rects[2][2]).toBeCloseTo(0.18); // last line up to the end point
    expect(quote).not.toContain('Otra columna');
  });

  it('works when dragged upwards', () => {
    const up = selectionRects(groupLines(boxes), { x: 0.18, y: 0.17 }, { x: 0.2, y: 0.11 });
    const down = selectionRects(groupLines(boxes), { x: 0.2, y: 0.11 }, { x: 0.18, y: 0.17 });
    expect(up.rects).toEqual(down.rects);
  });

  it('marks the dragged rectangle where there is no text (pictures)', () => {
    const { rects, quote } = selectionRects(groupLines(boxes), { x: 0.2, y: 0.6 }, { x: 0.5, y: 0.8 });
    expect(rects).toEqual([[0.2, 0.6, 0.3, expect.closeTo(0.2)]]);
    expect(quote).toBe('');
  });

  it('ignores a tap (no drag) on an empty area', () => {
    expect(selectionRects(groupLines(boxes), { x: 0.2, y: 0.6 }, { x: 0.2, y: 0.6 }).rects).toEqual([]);
  });
});
