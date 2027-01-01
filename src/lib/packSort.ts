/** Order of the packs on Home («Guardado en la app» and «En línea»). Pure. */

export type PackSort = 'az' | 'recent' | 'most' | 'least';

export interface SortKeys {
  /** Shown name; online packs: "folder/name", so a folder's packs stay together in A–Z. */
  title: string;
  /** When it was added (ms); 0 = unknown, goes last. */
  added: number;
  /** Seconds spent on it. */
  time: number;
}

export function sortPacks<T>(list: T[], sort: PackSort, keys: (p: T) => SortKeys): T[] {
  return list
    .map((p) => ({ p, k: keys(p) }))
    .sort((a, b) => {
      const by = sort === 'recent' ? b.k.added - a.k.added : sort === 'most' ? b.k.time - a.k.time : sort === 'least' ? a.k.time - b.k.time : 0;
      return by || a.k.title.localeCompare(b.k.title, undefined, { numeric: true });
    })
    .map((x) => x.p);
}
