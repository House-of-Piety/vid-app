import { describe, expect, it } from 'vitest';
import { sortPacks, type PackSort } from '../src/lib/packSort';
import { packDateOf } from '../src/lib/remote';

const packs = [
  { title: 'Historia/Tema 10', added: 300, time: 0 },
  { title: 'Historia/Tema 2', added: 100, time: 50 },
  { title: 'Materiales/Los cálculos', added: 900, time: 0 },
  { title: 'Cultura/Lecturas', added: 0, time: 700 },
];
const order = (s: PackSort) => sortPacks(packs, s, (p) => p).map((p) => p.title.split('/')[1]);

describe('pack order', () => {
  it('A–Z keeps folders together and counts numbers', () => {
    expect(order('az')).toEqual(['Lecturas', 'Tema 2', 'Tema 10', 'Los cálculos']);
  });
  it('recently added: newest first, unknown dates last', () => {
    expect(order('recent')).toEqual(['Los cálculos', 'Tema 10', 'Tema 2', 'Lecturas']);
  });
  it('time spent, ties by name', () => {
    expect(order('most')).toEqual(['Lecturas', 'Tema 2', 'Tema 10', 'Los cálculos']);
    expect(order('least')).toEqual(['Tema 10', 'Los cálculos', 'Tema 2', 'Lecturas']);
  });
  it("doesn't change the list it gets", () => {
    const before = packs.map((p) => p.title);
    order('recent');
    expect(packs.map((p) => p.title)).toEqual(before);
  });
});

describe('date of an online pack', () => {
  it('reads the last commit, and 0 when there is none', () => {
    expect(packDateOf([{ commit: { committer: { date: '2026-12-31T23:34:22Z' } } }])).toBe(Date.UTC(2026, 11, 31, 23, 34, 22));
    expect(packDateOf([])).toBe(0);
    expect(packDateOf({ message: 'x' })).toBe(0);
  });
});
