import { describe, expect, it } from 'vitest';
import { groupLines, type TextBox } from '../src/lib/pdfNotes';
import { lineText, reflow } from '../src/lib/pdfText';

const W = 600;
const H = 800;
/** A page from lines given in points: [y, size, text, x?]. */
function page(rows: [number, number, string, number?][]) {
  const boxes: TextBox[] = rows.map(([y, size, str, x = 50]) => ({ x: x / W, y: y / H, w: (str.length * size * 0.5) / W, h: (size * 1.1) / H, str }));
  return { lines: groupLines(boxes), w: W, h: H };
}
/** Body text 12 pt, lines every `lead` pt; a paragraph break adds `para` pt. */
function body(from: number, n: number, lead: number, text = (i: number) => `línea número ${i} de un párrafo de prueba`) {
  return Array.from({ length: n }, (_, i) => [from + i * lead, 12, text(i)] as [number, number, string]);
}

describe('PDF text mode', () => {
  it('puts spaces between runs only where the PDF leaves a gap', () => {
    const l = groupLines([
      { x: 0.1, y: 0.1, w: 0.1, h: 0.02, str: 'Hola' },
      { x: 0.21, y: 0.1, w: 0.1, h: 0.02, str: 'mundo' },
      { x: 0.31, y: 0.1, w: 0.02, h: 0.02, str: '.' },
    ])[0];
    expect(lineText(l, W, H)).toBe('Hola mundo.');
  });

  it('finds headings and paragraphs at single spacing', () => {
    const p = page([[40, 20, 'Capítulo 1: El inicio'], ...body(80, 3, 15), ...body(140, 2, 15), [300, 12, '1', 300]]);
    const b = reflow([p]);
    expect(b.map((x) => x.kind)).toEqual(['page', 'h', 'p', 'p']);
    expect(b[1].kind === 'h' && b[1].text).toBe('Capítulo 1: El inicio');
    expect(b[2].kind === 'p' && b[2].text.split('línea').length - 1).toBe(3);
  });

  it('measures the line spacing: 1.5 spacing is not a paragraph per line', () => {
    const p = page([...body(80, 6, 22), ...body(230, 4, 22)]);
    const b = reflow([p]).filter((x) => x.kind === 'p');
    expect(b).toHaveLength(2);
  });

  it('joins hyphenated words and continues a paragraph cut by the page end', () => {
    const p1 = page([...body(80, 2, 15), [110, 12, 'esto sigue en la otra pági-']]);
    const p2 = page([[60, 12, 'na y termina aquí con un punto final.'], ...body(100, 2, 15)]);
    const b = reflow([p1, p2]);
    const first = b.find((x) => x.kind === 'p');
    expect(first?.kind === 'p' && first.text.endsWith('otra página y termina aquí con un punto final.')).toBe(true);
    expect(b.filter((x) => x.kind === 'page')).toHaveLength(2);
  });
});
