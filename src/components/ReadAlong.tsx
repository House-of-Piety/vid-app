/**
 * Read-along panel: shows the media's `<name>.pdf` (the narrated text from Kokoromake) beside the
 * video / audio, and any PDF on its own (DocViewer). Free scrolling, never follows playback on its
 * own; "Current chapter" jumps to the page where the playing chapter starts (from the PDF's
 * bookmarks, else by finding the title text).
 *
 * Free zoom: pinch (two fingers) or Ctrl + wheel / trackpad pinch, 40–600 %, around the fingers;
 * the − / + buttons step by 25 %. While pinching the pages are scaled with a CSS transform; on release
 * the pages are laid out and drawn again at the new size.
 * Bookmarks and annotations (highlight, underline, notes) are kept on the device: lib/pdfNotes.ts.
 *
 * pdf.js (legacy build, for older Safari) is bundled and loaded only when the panel opens; its
 * worker is a bundled asset, so it works offline once the service worker has cached it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Icon } from './Icons';
import { reflow, type TextBlock } from '../lib/pdfText';

/** Text mode: the PDF's text reflowed at a size the reader picks (px). */
const TEXT_MIN = 13;
const TEXT_MAX = 36;
const clampText = (n: number) => Math.max(TEXT_MIN, Math.min(TEXT_MAX, Math.round(n)));
import {
  COLORS,
  emptyNotes,
  groupLines,
  loadNotes,
  notesKey,
  saveNotes,
  selectionRects,
  toggleBookmark,
  type Line,
  type Mark,
  type MarkKind,
  type PdfNotes,
} from '../lib/pdfNotes';

type PdfJs = typeof import('pdfjs-dist/legacy/build/pdf.mjs');
let pdfjs: Promise<PdfJs> | null = null;
function loadPdfJs(): Promise<PdfJs> {
  pdfjs ??= Promise.all([import('pdfjs-dist/legacy/build/pdf.mjs'), import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')]).then(
    ([lib, worker]) => {
      lib.GlobalWorkerOptions.workerSrc = worker.default;
      return lib;
    },
  );
  return pdfjs;
}

const GAP = 10; // px between pages
const PAD = 10; // px around the pages
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 6;
const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
type Tool = MarkKind | null;
const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

interface Props {
  getPdf: () => Promise<File>;
  /** Key for remembering the scroll position (the media item id). */
  docKey: string;
  chapterTitles: string[];
  chapterIdx: number;
  onClose: () => void;
  /** Shown on its own (not beside the player): a title and a Back button instead of Close. */
  title?: string;
}

/** A place in the document: page index (-1 = unknown) and how far down that page (0–1). */
interface Spot {
  page: number;
  frac: number;
}

/** Where each chapter starts in the PDF: its bookmarks first, then the title text on the pages. */
async function chapterSpots(doc: PDFDocumentProxy, titles: string[]): Promise<Spot[]> {
  const out: Spot[] = titles.map(() => ({ page: -1, frac: 0 }));
  if (!titles.length) return out;
  /** PDF y (from the bottom of the page) → fraction from the top, a little above the line. */
  const fracAt = async (page: number, y: unknown, lineH = 14) => {
    if (typeof y !== 'number') return 0;
    const [, y0, , y1] = (await doc.getPage(page + 1)).view;
    return Math.min(1, Math.max(0, (y1 - y - lineH * 0.6) / (y1 - y0)));
  };
  try {
    const outline = (await doc.getOutline()) ?? [];
    const flat: { title: string; dest: unknown }[] = [];
    const walk = (items: typeof outline) => {
      for (const it of items) {
        flat.push({ title: it.title, dest: it.dest });
        if (it.items?.length) walk(it.items);
      }
    };
    walk(outline);
    const spotOf = async (dest: unknown): Promise<Spot> => {
      const d = typeof dest === 'string' ? await doc.getDestination(dest) : (dest as unknown[] | null);
      const ref = d?.[0];
      if (ref == null) return { page: -1, frac: 0 };
      const page = typeof ref === 'number' ? ref : await doc.getPageIndex(ref as Parameters<PDFDocumentProxy['getPageIndex']>[0]);
      // [page, {name: 'XYZ'}, left, top, zoom] / FitH / FitBH carry a top coordinate; others start at the page top.
      const kind = (d?.[1] as { name?: string } | undefined)?.name;
      const top = kind === 'XYZ' ? d?.[3] : kind === 'FitH' || kind === 'FitBH' ? d?.[2] : null;
      return { page, frac: await fracAt(page, top, 0) };
    };
    const spots = await Promise.all(flat.map((f) => spotOf(f.dest).catch(() => ({ page: -1, frac: 0 }))));
    titles.forEach((t, i) => {
      const j = flat.findIndex((f, k) => spots[k].page >= 0 && norm(f.title) === norm(t));
      if (j >= 0) out[i] = spots[j];
    });
    // Same number of bookmarks as chapters: take them in order for the ones not matched by title.
    if (flat.length === titles.length) titles.forEach((_, i) => out[i].page < 0 && (out[i] = spots[i]));
  } catch {
    /* no outline */
  }
  if (out.every((s) => s.page >= 0) || doc.numPages > 400) return out;
  // Fallback: look for each missing title in the page text, in order.
  try {
    let from = 0;
    for (let i = 0; i < titles.length; i++) {
      if (out[i].page >= 0) {
        from = out[i].page;
        continue;
      }
      const want = norm(titles[i]);
      for (let p = from; p < doc.numPages && want; p++) {
        const items = (await (await doc.getPage(p + 1)).getTextContent()).items.filter((x) => 'str' in x);
        let text = '';
        const starts: number[] = [];
        for (const it of items) {
          starts.push(text.length);
          text += norm(it.str) + ' ';
        }
        const at = text.indexOf(want);
        if (at < 0) continue;
        let k = starts.length - 1;
        while (k > 0 && starts[k] > at) k--;
        const tr = items[k]?.transform as number[] | undefined;
        out[i] = { page: p, frac: await fracAt(p, tr?.[5], tr ? Math.abs(tr[3]) : 14) };
        from = p;
        break;
      }
    }
  } catch {
    /* text search is best effort */
  }
  return out;
}

/** Text lines of a page as page fractions (for snapping highlights to the text), cached per page. */
async function pageLines(doc: PDFDocumentProxy, index: number): Promise<Line[]> {
  const page = await doc.getPage(index + 1);
  const vp = page.getViewport({ scale: 1 });
  const items = (await page.getTextContent()).items;
  const boxes = [];
  for (const it of items) {
    if (!('str' in it) || !it.str.trim()) continue;
    const [, , , d, e, f] = it.transform as number[];
    const h = it.height || Math.abs(d) || 10;
    // corners in PDF space (a little below the baseline for descenders) → viewport → fractions
    const [ax, ay] = vp.convertToViewportPoint(e, f - h * 0.22);
    const [bx, by] = vp.convertToViewportPoint(e + it.width, f + h * 0.88);
    const x = Math.min(ax, bx) / vp.width;
    const y = Math.min(ay, by) / vp.height;
    boxes.push({ x, y, w: Math.abs(bx - ax) / vp.width, h: Math.abs(by - ay) / vp.height, str: it.str });
  }
  return groupLines(boxes);
}

/** Where the page column starts inside the scroll area's content (it is centred when narrower). */
function columnOrigin(el: HTMLElement, pages: HTMLElement) {
  const a = el.getBoundingClientRect();
  const b = pages.getBoundingClientRect();
  return { x: b.left - a.left + el.scrollLeft, y: b.top - a.top + el.scrollTop };
}

let markSeq = 0;
const newId = () => `${Date.now().toString(36)}-${(markSeq++).toString(36)}`;

/** The note editor: a new note at a point, or an existing mark (its note text, colour, delete). */
type Editing = { kind: 'mark'; id: string } | { kind: 'new-note'; page: number; x: number; y: number };

export function ReadAlong({ getPdf, docKey, chapterTitles, chapterIdx, onClose, title }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pagesRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(() => clampZoom(Number(localStorage.getItem('readZoom')) || 1));
  const [page, setPage] = useState(0);
  const [chSpots, setChSpots] = useState<Spot[]>([]);
  /** Where the reader is: page index + fraction into it. Kept across resizes and zoom changes. */
  const anchor = useRef<{ page: number; frac: number } | null>(null);
  const placed = useRef(false);

  // notes: bookmarks + marks, saved on the device for this PDF (name + size)
  const [notesId, setNotesId] = useState<string | null>(null);
  const [notes, setNotes] = useState<PdfNotes>(emptyNotes);
  const [tool, setTool] = useState<Tool>(null);
  const [tools, setTools] = useState(false);
  const [color, setColor] = useState<string>(() => localStorage.getItem('readColor') || COLORS[0]);
  const [listOpen, setListOpen] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const undo = useRef<string[]>([]);
  const linesCache = useRef(new Map<number, Promise<Line[]>>());

  // ---------- load ----------
  useEffect(() => {
    let cancelled = false;
    let task: { destroy(): Promise<void> } | null = null;
    setDoc(null);
    setSizes([]);
    setError(null);
    setNotesId(null);
    setNotes(emptyNotes());
    linesCache.current = new Map();
    undo.current = [];
    placed.current = false;
    (async () => {
      const [lib, file] = await Promise.all([loadPdfJs(), getPdf()]);
      if (cancelled) return;
      const key = notesKey(file);
      void loadNotes(key).then((n) => {
        if (cancelled) return;
        setNotes(n);
        setNotesId(key);
      });
      // pdf.js 6 never compiles code from a PDF (no font eval) and doesn't run PDF JavaScript here
      const loading = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
      task = loading;
      const loaded = await loading.promise;
      if (cancelled) return;
      const s: { w: number; h: number }[] = [];
      for (let i = 1; i <= loaded.numPages; i++) {
        const vp = (await loaded.getPage(i)).getViewport({ scale: 1 });
        s.push({ w: vp.width, h: vp.height });
      }
      if (cancelled) return;
      setSizes(s);
      setDoc(loaded);
    })().catch((e: unknown) => {
      if (!cancelled) setError(`No se pudo abrir el PDF${e instanceof Error && e.message ? `: ${e.message}` : ''}.`);
    });
    return () => {
      cancelled = true;
      void task?.destroy(); // also stops the worker
    };
  }, [getPdf]);

  /** Changes the notes and saves them (IndexedDB, right away: a note is small and typed rarely). */
  const updateNotes = useCallback(
    (fn: (n: PdfNotes) => PdfNotes) => {
      setNotes((n) => {
        const next = fn(n);
        if (notesId) void saveNotes(notesId, next).catch(() => undefined);
        return next;
      });
    },
    [notesId],
  );

  const getLines = useCallback(
    (i: number) => {
      if (!doc) return Promise.resolve([] as Line[]);
      let p = linesCache.current.get(i);
      if (!p) {
        p = pageLines(doc, i).catch(() => [] as Line[]);
        linesCache.current.set(i, p);
      }
      return p;
    },
    [doc],
  );

  const titlesKey = chapterTitles.join('\u0000');
  useEffect(() => {
    if (!doc) return;
    let cancelled = false;
    void chapterSpots(doc, chapterTitles).then((p) => !cancelled && setChSpots(p));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc, titlesKey]);

  // ---------- layout ----------
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let t = 0;
    const ro = new ResizeObserver(() => {
      window.clearTimeout(t);
      // Debounced: dragging the divider shouldn't re-render every page on every frame.
      t = window.setTimeout(() => setWidth(el.clientWidth), width ? 120 : 0);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      window.clearTimeout(t);
    };
  }, [width]);

  // floor + 1 px spare: a sub-pixel overflow would show a horizontal scrollbar at 100 %.
  const pageW = Math.max(60, Math.floor((width - 2 * PAD - 1) * zoom));
  const layout = useMemo(() => {
    let y = PAD;
    return sizes.map((s) => {
      const h = Math.round((pageW * s.h) / s.w);
      const top = y;
      y += h + GAP;
      return { top, h };
    });
  }, [sizes, pageW]);
  const totalH = layout.length ? layout[layout.length - 1].top + layout[layout.length - 1].h + PAD : 0;

  const pageAt = useCallback(
    (y: number) => {
      let lo = 0;
      let hi = layout.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (layout[mid].top <= y) lo = mid;
        else hi = mid - 1;
      }
      return Math.max(0, lo);
    },
    [layout],
  );

  const scrollToPage = useCallback(
    (p: number, frac = 0, smooth = false) => {
      const el = scrollRef.current;
      const l = layout[p];
      if (!el || !l) return;
      el.scrollTo({ top: Math.max(0, l.top - PAD + frac * l.h), behavior: smooth ? 'smooth' : 'auto' });
    },
    [layout],
  );

  /** After a pinch / wheel zoom: keep the point under the fingers where it was (set in commitZoom). */
  /** The spot is kept as page index + position inside that page (fractions): margins and gaps don't scale. */
  const zoomFocus = useRef<{ page: number; fx: number; fy: number; mx: number; my: number } | null>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  // First placement: the current chapter's page, else where this file was last read, else the top.
  // Afterwards: keep the same spot in view when the width or the zoom changes.
  useLayoutEffect(() => {
    if (!layout.length || !width) return;
    if (!placed.current) {
      const ch = chSpots[chapterIdx];
      if (ch === undefined && chapterTitles.length) return; // wait for the chapter → page map
      placed.current = true;
      if (ch !== undefined && ch.page >= 0) return scrollToPage(ch.page, ch.frac);
      try {
        const saved = JSON.parse(localStorage.getItem('readPos') ?? '{}')[docKey] as { page: number; frac: number } | undefined;
        if (saved) return scrollToPage(Math.min(saved.page, layout.length - 1), saved.frac);
      } catch {
        /* ignore */
      }
      return;
    }
    const f = zoomFocus.current;
    const el = scrollRef.current;
    const pages = pagesRef.current;
    if (f && el && pages) {
      zoomFocus.current = null;
      const o = columnOrigin(el, pages);
      const l = layout[Math.min(f.page, layout.length - 1)];
      el.scrollLeft = o.x + PAD + f.fx * pageW - f.mx;
      el.scrollTop = o.y + l.top + f.fy * l.h - f.my;
      return;
    }
    if (anchor.current) scrollToPage(Math.min(anchor.current.page, layout.length - 1), anchor.current.frac);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, width, chSpots]);

  const savePos = useRef(0);
  const onScroll = () => {
    const el = scrollRef.current;
    if (!el || !layout.length || !placed.current) return;
    const y = el.scrollTop + PAD;
    const p = pageAt(y);
    anchor.current = { page: p, frac: Math.min(1, Math.max(0, (y - layout[p].top) / layout[p].h)) };
    setPage(pageAt(el.scrollTop + el.clientHeight / 3));
    window.clearTimeout(savePos.current);
    savePos.current = window.setTimeout(() => {
      try {
        const all = JSON.parse(localStorage.getItem('readPos') ?? '{}') as Record<string, unknown>;
        all[docKey] = anchor.current;
        const keys = Object.keys(all);
        for (const k of keys.slice(0, Math.max(0, keys.length - 50))) delete all[k]; // keep the last 50 files
        localStorage.setItem('readPos', JSON.stringify(all));
      } catch {
        /* storage full or blocked: not important */
      }
    }, 400);
  };

  // ---------- zoom ----------
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;

  /** Sets the zoom so that the point (mx, my) of the scroll view keeps showing the same spot. */
  const commitZoom = useCallback((target: number, mx?: number, my?: number, q?: { x: number; y: number }) => {
    const el = scrollRef.current;
    const pages = pagesRef.current;
    const z0 = zoomRef.current;
    const z = clampZoom(target);
    if (!el || !pages || Math.abs(z - z0) < 0.001) return;
    const cx = mx ?? el.clientWidth / 2;
    const cy = my ?? el.clientHeight / 3;
    // the spot under the point, in the page column's own coordinates (before the change)
    const o = columnOrigin(el, pages);
    const qx = q?.x ?? el.scrollLeft + cx - o.x;
    const qy = q?.y ?? el.scrollTop + cy - o.y;
    const lay = layoutRef.current;
    if (lay.length) {
      let p = 0;
      while (p + 1 < lay.length && lay[p + 1].top <= qy) p++;
      const w0 = pages.offsetWidth - 2 * PAD;
      zoomFocus.current = { page: p, fx: (qx - PAD) / w0, fy: (qy - lay[p].top) / lay[p].h, mx: cx, my: cy };
    }
    setZoom(z);
    localStorage.setItem('readZoom', String(z));
  }, []);

  const stepZoom = (dir: 1 | -1) => commitZoom(Math.round(zoomRef.current * (dir > 0 ? 1.25 : 0.8) * 100) / 100);

  // Pinch (touch) and Ctrl + wheel (PC, trackpad pinch): preview with a transform, lay out on release.
  useEffect(() => {
    const el = scrollRef.current;
    const pages = pagesRef.current;
    if (!el || !pages) return;
    let pinch: { d0: number; qx: number; qy: number; m0x: number; m0y: number; s: number; mx: number; my: number } | null = null;
    const local = (x: number, y: number) => {
      const r = el.getBoundingClientRect();
      return { x: x - r.left, y: y - r.top };
    };
    const show = (s: number, qx: number, qy: number, dx: number, dy: number) => {
      pages.style.transformOrigin = `${qx}px ${qy}px`;
      pages.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
    };
    const clear = () => {
      pages.style.transform = '';
      pages.style.transformOrigin = '';
    };
    const two = (t: TouchList) => {
      const a = local(t[0].clientX, t[0].clientY);
      const b = local(t[1].clientX, t[1].clientY);
      return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    };
    const onStart = (e: TouchEvent) => {
      if (e.touches.length !== 2) return;
      const { d, mx, my } = two(e.touches);
      const o = columnOrigin(el, pages);
      pinch = { d0: d, qx: el.scrollLeft + mx - o.x, qy: el.scrollTop + my - o.y, m0x: mx, m0y: my, s: 1, mx, my };
    };
    const onMove = (e: TouchEvent) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault(); // no page zoom, no native two-finger scroll while pinching
      const { d, mx, my } = two(e.touches);
      const z0 = zoomRef.current;
      pinch.s = clampZoom(z0 * (d / pinch.d0)) / z0;
      pinch.mx = mx;
      pinch.my = my;
      show(pinch.s, pinch.qx, pinch.qy, mx - pinch.m0x, my - pinch.m0y);
    };
    const onEnd = (e: TouchEvent) => {
      if (!pinch || e.touches.length >= 2) return;
      const p = pinch;
      pinch = null;
      clear();
      if (Math.abs(p.s - 1) > 0.01) commitZoom(zoomRef.current * p.s, p.mx, p.my, { x: p.qx, y: p.qy });
      else {
        // just a two-finger pan
        el.scrollLeft -= p.mx - p.m0x;
        el.scrollTop -= p.my - p.m0y;
      }
    };
    let wheel: { s: number; qx: number; qy: number; mx: number; my: number; t: number } | null = null;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const { x: mx, y: my } = local(e.clientX, e.clientY);
      if (!wheel) {
        const o = columnOrigin(el, pages);
        wheel = { s: 1, qx: el.scrollLeft + mx - o.x, qy: el.scrollTop + my - o.y, mx, my, t: 0 };
      }
      const z0 = zoomRef.current;
      wheel.s = clampZoom(z0 * wheel.s * Math.exp(-e.deltaY * 0.01)) / z0;
      show(wheel.s, wheel.qx, wheel.qy, mx - wheel.mx, my - wheel.my);
      window.clearTimeout(wheel.t);
      wheel.t = window.setTimeout(() => {
        const w = wheel!;
        wheel = null;
        clear();
        commitZoom(zoomRef.current * w.s, mx, my, { x: w.qx, y: w.qy });
      }, 180);
    };
    const noGesture = (e: Event) => e.preventDefault(); // iOS: no page zoom on the panel
    el.addEventListener('touchstart', onStart, { passive: true });
    el.addEventListener('touchmove', onMove, { passive: false });
    el.addEventListener('touchend', onEnd);
    el.addEventListener('touchcancel', onEnd);
    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', noGesture);
    return () => {
      el.removeEventListener('touchstart', onStart);
      el.removeEventListener('touchmove', onMove);
      el.removeEventListener('touchend', onEnd);
      el.removeEventListener('touchcancel', onEnd);
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', noGesture);
      if (wheel) window.clearTimeout(wheel.t);
      clear();
    };
    // the page column exists once the document is shown
  }, [commitZoom, error, doc]);

  // ---------- notes ----------
  const addMark = useCallback(
    (m: Omit<Mark, 'id' | 'at' | 'color'>) => {
      const mark: Mark = { ...m, id: newId(), at: Date.now(), color };
      undo.current.push(mark.id);
      updateNotes((n) => ({ ...n, marks: [...n.marks, mark] }));
      return mark;
    },
    [color, updateNotes],
  );
  const onCreate = useCallback(
    (m: Omit<Mark, 'id' | 'at' | 'color'>) => {
      if (m.kind === 'note') setEditing({ kind: 'new-note', page: m.page, x: m.rects[0][0], y: m.rects[0][1] });
      else addMark(m);
    },
    [addMark],
  );
  const onOpenMark = useCallback((id: string) => setEditing({ kind: 'mark', id }), []);
  const removeMark = (id: string) => updateNotes((n) => ({ ...n, marks: n.marks.filter((m) => m.id !== id) }));
  const undoLast = () => {
    const id = undo.current.pop();
    if (id) removeMark(id);
  };
  const pickColor = (c: string) => {
    setColor(c);
    localStorage.setItem('readColor', c);
  };
  const marksByPage = useMemo(() => {
    const m = new Map<number, Mark[]>();
    for (const k of notes.marks) m.set(k.page, [...(m.get(k.page) ?? []), k]);
    return m;
  }, [notes.marks]);
  const bookmarked = useMemo(() => new Set(notes.bookmarks.map((b) => b.page)), [notes.bookmarks]);
  const isMarked = bookmarked.has(page);

  const curCh = chSpots[chapterIdx];
  const pct = `${Math.round(zoom * 100)} %`;

  // ---------- text mode (reflowed text, any size) ----------
  const [textMode, setTextModeState] = useState(() => localStorage.getItem('readText') === '1');
  const [textSize, setTextSizeState] = useState(() => clampText(Number(localStorage.getItem('readTextSize')) || 19));
  const [blocks, setBlocks] = useState<TextBlock[] | null>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const setTextSize = (n: number) => {
    const v = clampText(n);
    setTextSizeState(v);
    localStorage.setItem('readTextSize', String(v));
  };
  const setTextMode = (on: boolean) => {
    setTextModeState(on);
    localStorage.setItem('readText', on ? '1' : '0');
    if (on) {
      setTools(false);
      setTool(null);
    } else requestAnimationFrame(() => scrollToPage(page)); // back on the page that was being read
  };
  useEffect(() => {
    if (!textMode || !doc || blocks || !sizes.length) return;
    let cancelled = false;
    void Promise.all(sizes.map((_, i) => getLines(i))).then((all) => {
      if (!cancelled) setBlocks(reflow(all.map((lines, i) => ({ lines, w: sizes[i].w, h: sizes[i].h }))));
    });
    return () => {
      cancelled = true;
    };
  }, [textMode, doc, blocks, sizes, getLines]);
  useEffect(() => setBlocks(null), [doc]);
  /** Scroll the text to a page's start (or a chapter heading). */
  const textTo = useCallback((sel: string, smooth = false) => {
    const box = textRef.current;
    const el = box?.querySelector<HTMLElement>(sel);
    if (box && el) box.scrollTo({ top: el.offsetTop - 8, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  // entering text mode (or once the text is ready): the page being read
  const textPlaced = useRef(false);
  useEffect(() => {
    if (!textMode) {
      textPlaced.current = false;
      return;
    }
    if (blocks && !textPlaced.current) {
      textPlaced.current = true;
      requestAnimationFrame(() => textTo(`[data-page="${page}"]`));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [textMode, blocks]);
  const onTextScroll = () => {
    const box = textRef.current;
    if (!box) return;
    let p = 0;
    for (const m of box.querySelectorAll<HTMLElement>('[data-page]')) {
      if (m.offsetTop <= box.scrollTop + box.clientHeight / 3) p = Number(m.dataset.page);
      else break;
    }
    if (p !== page) setPage(p);
    anchor.current = { page: p, frac: 0 };
  };
  const goChapterText = () => {
    const t = chapterTitles[chapterIdx];
    const i = blocks?.findIndex((b) => b.kind === 'h' && t && norm(b.text).includes(norm(t))) ?? -1;
    if (i >= 0) textTo(`[data-block="${i}"]`, true);
    else if (curCh && curCh.page >= 0) textTo(`[data-page="${curCh.page}"]`, true);
  };

  return (
    <aside
      className={`reader${tool ? ' drawing' : ''}`}
      aria-label="Leer a la vez"
      // Keep pointer and key events away from the player (tap = play/pause, arrows = seek/volume).
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      <header className="reader-bar">
        {title && (
          <>
            <button className="icon-btn" onClick={onClose} aria-label="Volver">
              <Icon name="back" />
            </button>
            <span className="doc-title">{title}</span>
          </>
        )}
        <span className="reader-page muted small" aria-live="off">
          {sizes.length ? `pág. ${page + 1}/${sizes.length}` : error ? '' : 'Cargando…'}
        </span>
        {!title && <div className="spacer" />}
        {curCh && curCh.page >= 0 && (
          <button
            className="btn reader-now"
            onClick={() => (textMode ? goChapterText() : scrollToPage(curCh.page, curCh.frac, true))}
            title="Ir al capítulo que está sonando"
          >
            Capítulo actual
          </button>
        )}
        <button
          className={`icon-btn${isMarked ? ' on' : ''}`}
          onClick={() => updateNotes((n) => toggleBookmark(n, page))}
          disabled={!sizes.length}
          aria-pressed={isMarked}
          aria-label={isMarked ? `Quitar el marcador de la página ${page + 1}` : `Marcar la página ${page + 1}`}
          title={isMarked ? 'Quitar marcador' : 'Marcar esta página'}
        >
          <Icon name={isMarked ? 'bookmark' : 'bookmarkAdd'} />
        </button>
        <button
          className={`icon-btn${listOpen ? ' on' : ''}`}
          onClick={() => setListOpen((o) => !o)}
          disabled={!sizes.length}
          aria-expanded={listOpen}
          aria-label="Marcadores y notas"
          title="Marcadores y notas"
        >
          <Icon name="chapters" />
        </button>
        <button
          className={`icon-btn${tools ? ' on' : ''}`}
          onClick={() => {
            setTools((t) => !t);
            setTool(null);
          }}
          disabled={!sizes.length || textMode}
          aria-expanded={tools}
          aria-label="Resaltar, subrayar y notas"
          title="Resaltar, subrayar, notas"
        >
          <Icon name="practice" />
        </button>
        <button
          className={`icon-btn reader-aa${textMode ? ' on' : ''}`}
          onClick={() => setTextMode(!textMode)}
          disabled={!sizes.length}
          aria-pressed={textMode}
          aria-label={textMode ? 'Ver las páginas' : 'Modo texto: elegir el tamaño de letra'}
          title={textMode ? 'Ver las páginas' : 'Modo texto (tamaño de letra)'}
        >
          Aa
        </button>
        {textMode ? (
          <>
            <button className="icon-btn" onClick={() => setTextSize(textSize - 2)} disabled={textSize <= TEXT_MIN} aria-label="Letra más pequeña" title="Letra más pequeña">
              A−
            </button>
            <span className="reader-zoom muted small" aria-label={`Tamaño de letra ${textSize}`}>
              {textSize}
            </span>
            <button className="icon-btn" onClick={() => setTextSize(textSize + 2)} disabled={textSize >= TEXT_MAX} aria-label="Letra más grande" title="Letra más grande">
              A+
            </button>
          </>
        ) : (
          <>
            <button className="icon-btn" onClick={() => stepZoom(-1)} disabled={zoom <= MIN_ZOOM} aria-label="Alejar" title="Alejar (o pellizca)">
              −
            </button>
            <button className="reader-zoom muted small" onClick={() => commitZoom(1)} title="Volver al ancho de página" aria-label={`Zoom ${pct}, volver al ancho de página`}>
              {pct}
            </button>
            <button className="icon-btn" onClick={() => stepZoom(1)} disabled={zoom >= MAX_ZOOM} aria-label="Acercar" title="Acercar (o pellizca)">
              +
            </button>
          </>
        )}
        {!title && (
          <button className="icon-btn" onClick={onClose} aria-label="Cerrar la lectura" title="Cerrar">
            <Icon name="close" />
          </button>
        )}
      </header>
      {tools && (
        <div className="reader-tools" role="toolbar" aria-label="Herramientas de anotación">
          {(
            [
              ['highlight', 'highlight', 'Resaltar'],
              ['underline', 'underline', 'Subrayar'],
              ['note', 'note', 'Nota'],
            ] as const
          ).map(([k, icon, label]) => (
            <button key={k} className={`tool-btn${tool === k ? ' on' : ''}`} onClick={() => setTool((t) => (t === k ? null : k))} aria-pressed={tool === k}>
              <Icon name={icon} size={18} />
              <span>{label}</span>
            </button>
          ))}
          <span className="tool-colors">
            {COLORS.map((c) => (
              <button
                key={c}
                className={`swatch${c === color ? ' on' : ''}`}
                style={{ background: c }}
                onClick={() => pickColor(c)}
                aria-label={`Color ${COLORS.indexOf(c) + 1}`}
                aria-pressed={c === color}
              />
            ))}
          </span>
          <button className="tool-btn" onClick={undoLast} disabled={!undo.current.length} title="Deshacer la última marca">
            Deshacer
          </button>
          <span className="tool-hint muted small">
            {tool === 'note' ? 'Toca donde va la nota.' : tool ? 'Arrastra sobre el texto. Con dos dedos te desplazas y haces zoom.' : 'Elige una herramienta. Toca una marca para editarla.'}
          </span>
        </div>
      )}
      <div className="reader-body">
      {textMode && (
        <div className="reader-text" ref={textRef} onScroll={onTextScroll} style={{ fontSize: textSize }} tabIndex={0}>
          {!blocks ? (
            <p className="reader-msg">Preparando el texto…</p>
          ) : (
            <>
              <p className="muted small reader-text-note">Solo el texto del PDF, sin imágenes. Toca «pág.» para ver la página original.</p>
              {blocks.map((b, i) =>
                b.kind === 'page' ? (
                  <button key={i} className="reader-text-page muted small" data-page={b.page} onClick={() => setTextMode(false)}>
                    pág. {b.page + 1}
                  </button>
                ) : b.kind === 'h' ? (
                  <h3 key={i} data-block={i}>
                    {b.text}
                  </h3>
                ) : (
                  <p key={i} data-block={i}>
                    {b.text}
                  </p>
                ),
              )}
              {blocks.every((b) => b.kind === 'page') && <p className="reader-msg">Este PDF no tiene texto (son imágenes o páginas escaneadas).</p>}
            </>
          )}
        </div>
      )}
      <div
        className="reader-scroll"
        ref={scrollRef}
        onScroll={onScroll}
        tabIndex={0}
        style={{ overflowX: pageW + 2 * PAD > width ? 'auto' : 'hidden' }}
      >
        {error ? (
          <p className="reader-msg">{error}</p>
        ) : (
          <div className="reader-pages" ref={pagesRef} style={{ height: totalH, width: pageW + 2 * PAD }}>
            {doc &&
              width > 0 &&
              layout.map((l, i) => (
                <PdfPage
                  key={i}
                  doc={doc}
                  index={i}
                  top={l.top}
                  width={pageW}
                  height={l.h}
                  root={scrollRef}
                  marks={marksByPage.get(i)}
                  bookmarked={bookmarked.has(i)}
                  tool={tool}
                  color={color}
                  getLines={getLines}
                  onCreate={onCreate}
                  onOpen={onOpenMark}
                />
              ))}
          </div>
        )}
      </div>
      </div>
      {listOpen && (
        <NotesList
          notes={notes}
          onGo={(p, y) => {
            setListOpen(false);
            // bookmarks and marks are on the pages: in text mode, jump to that page's text
            if (textMode) textTo(`[data-page="${p}"]`, true);
            else scrollToPage(p, Math.max(0, y - 0.08), true);
          }}
          onClose={() => setListOpen(false)}
        />
      )}
      {editing && (
        <NoteEditor
          editing={editing}
          notes={notes}
          onSaveNew={(text) => {
            if (editing.kind === 'new-note' && text.trim())
              addMark({ page: editing.page, kind: 'note', rects: [[editing.x, editing.y, 0, 0]], text: text.trim() });
            setEditing(null);
          }}
          onUpdate={(id, patch) => updateNotes((n) => ({ ...n, marks: n.marks.map((m) => (m.id === id ? { ...m, ...patch } : m)) }))}
          onDelete={(id) => {
            removeMark(id);
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </aside>
  );
}

/** One page: a placeholder of the right size; drawn into a canvas only while it is near the view. */
function PdfPage({
  doc,
  index,
  top,
  width,
  height,
  root,
  marks,
  bookmarked,
  tool,
  color,
  getLines,
  onCreate,
  onOpen,
}: {
  doc: PDFDocumentProxy;
  index: number;
  top: number;
  width: number;
  height: number;
  root: React.RefObject<HTMLDivElement | null>;
  marks?: Mark[];
  bookmarked: boolean;
  tool: Tool;
  color: string;
  getLines: (i: number) => Promise<Line[]>;
  onCreate: (m: Omit<Mark, 'id' | 'at' | 'color'>) => void;
  onOpen: (id: string) => void;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);
  const [draft, setDraft] = useState<{ rects: [number, number, number, number][] } | null>(null);
  const drag = useRef<{ id: number; a: { x: number; y: number }; lines: Line[] | null; seq: number } | null>(null);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const io = new IntersectionObserver((es) => setNear(es[es.length - 1].isIntersecting), {
      root: root.current,
      rootMargin: '150% 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!near || !canvas) return;
    let task: RenderTask | null = null;
    let cancelled = false;
    void doc.getPage(index + 1).then((page: PDFPageProxy) => {
      if (cancelled) return;
      const base = page.getViewport({ scale: 1 });
      // Sharp on high-DPI screens, but stay under iOS's canvas size limit (~16 M pixels; keep it well below).
      let scale = (width / base.width) * Math.min(window.devicePixelRatio || 1, 3);
      const maxPx = 8e6;
      if (base.width * base.height * scale * scale > maxPx) scale = Math.sqrt(maxPx / (base.width * base.height));
      const vp = page.getViewport({ scale });
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      task = page.render({ canvas, viewport: vp });
      task.promise.catch(() => undefined);
    });
    return () => {
      cancelled = true;
      task?.cancel();
    };
  }, [near, doc, index, width]);

  // Free the canvas memory when the page scrolls far away (phones run out with many big canvases).
  useEffect(() => {
    if (!near && canvasRef.current) {
      canvasRef.current.width = 0;
      canvasRef.current.height = 0;
    }
  }, [near]);

  const at = (e: React.PointerEvent) => {
    const r = boxRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const onDown = (e: React.PointerEvent) => {
    if (!tool || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (tool === 'note') {
      e.preventDefault(); // don't move the focus to the page: the note editor takes it
      const p = at(e);
      onCreate({ page: index, kind: 'note', rects: [[p.x, p.y, 0, 0]] });
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const d = { id: e.pointerId, a: at(e), lines: null as Line[] | null, seq: 0 };
    drag.current = d;
    void getLines(index).then((l) => {
      if (drag.current === d) d.lines = l;
    });
  };
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    setDraft({ rects: selectionRects(d.lines ?? [], d.a, at(e)).rects });
  };
  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    setDraft(null);
    if (tool !== 'highlight' && tool !== 'underline') return;
    const b = at(e);
    void getLines(index).then((lines) => {
      const { rects, quote } = selectionRects(lines, d.a, b);
      if (rects.length) onCreate({ page: index, kind: tool, rects, quote: quote || undefined });
    });
  };
  const onCancel = () => {
    drag.current = null;
    setDraft(null);
  };

  const ar = height / width; // the overlay's viewBox is 1 wide and `ar` high, so lines keep their thickness
  return (
    <div ref={boxRef} className="reader-page-box" style={{ top, width, height }} aria-label={`Página ${index + 1}`}>
      <canvas ref={canvasRef} />
      <svg
        className={`page-marks${tool ? ' active' : ''}`}
        viewBox={`0 0 1 ${ar}`}
        preserveAspectRatio="none"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onCancel}
      >
        {marks?.map((m) =>
          m.kind === 'note' ? null : (
            <g
              key={m.id}
              className="mark"
              onClick={(e) => {
                if (tool) return;
                e.stopPropagation();
                onOpen(m.id);
              }}
            >
              {m.rects.map(([x, y, w, h], j) =>
                m.kind === 'highlight' ? (
                  <rect key={j} x={x} y={y * ar} width={w} height={h * ar} fill={m.color} className="hl" />
                ) : (
                  <g key={j}>
                    <rect x={x} y={y * ar} width={w} height={h * ar} fill="transparent" />
                    <rect x={x} y={(y + h) * ar - 0.004} width={w} height={0.004} fill={m.color} className="ul" />
                  </g>
                ),
              )}
              {m.text && <circle cx={m.rects[0][0] + m.rects[0][2]} cy={m.rects[0][1] * ar} r={0.008} fill="#e0581c" />}
            </g>
          ),
        )}
        {draft?.rects.map(([x, y, w, h], j) =>
          tool === 'underline' ? (
            <rect key={j} x={x} y={(y + h) * ar - 0.004} width={w} height={0.004} fill={color} />
          ) : (
            <rect key={j} x={x} y={y * ar} width={w} height={h * ar} fill={color} className="hl" />
          ),
        )}
      </svg>
      {marks
        ?.filter((m) => m.kind === 'note')
        .map((m) => (
          <button
            key={m.id}
            className="note-pin"
            style={{ left: `${m.rects[0][0] * 100}%`, top: `${m.rects[0][1] * 100}%`, background: m.color }}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(m.id);
            }}
            aria-label={`Nota: ${m.text ?? ''}`}
            title={m.text}
          >
            <Icon name="note" size={14} />
          </button>
        ))}
      {bookmarked && (
        <span className="page-ribbon" aria-label="Página marcada">
          <Icon name="bookmark" size={22} />
        </span>
      )}
    </div>
  );
}

/** Bookmarks and notes of this PDF, by page; tap one to go there. */
function NotesList({ notes, onGo, onClose }: { notes: PdfNotes; onGo: (page: number, y: number) => void; onClose: () => void }) {
  const marks = [...notes.marks].sort((a, b) => a.page - b.page || a.rects[0][1] - b.rects[0][1]);
  const kindLabel = { highlight: 'Resaltado', underline: 'Subrayado', note: 'Nota' } as const;
  return (
    <div className="reader-list" role="dialog" aria-label="Marcadores y notas">
      <div className="reader-list-head">
        <strong>Marcadores y notas</strong>
        <button className="icon-btn" onClick={onClose} aria-label="Cerrar">
          <Icon name="close" />
        </button>
      </div>
      <div className="reader-list-body">
        <h4>Marcadores</h4>
        {notes.bookmarks.length ? (
          <ul>
            {notes.bookmarks.map((b) => (
              <li key={b.page}>
                <button onClick={() => onGo(b.page, 0.08)}>
                  <Icon name="bookmark" size={16} /> Página {b.page + 1}
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Todavía ninguno: el botón de la cinta marca la página que estás leyendo.</p>
        )}
        <h4>Resaltados y notas</h4>
        {marks.length ? (
          <ul>
            {marks.map((m) => (
              <li key={m.id}>
                <button onClick={() => onGo(m.page, m.rects[0][1])}>
                  <span className="swatch small" style={{ background: m.color }} />
                  <span className="list-text">
                    <span className="muted small">
                      p. {m.page + 1} · {kindLabel[m.kind]}
                    </span>
                    {m.quote && <span className="list-quote">“{m.quote.length > 140 ? `${m.quote.slice(0, 140)}…` : m.quote}”</span>}
                    {m.text && <span>{m.text}</span>}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted small">Todavía ninguno: el botón del lápiz tiene resaltar, subrayar y notas.</p>
        )}
      </div>
    </div>
  );
}

/** Writes a new note, or edits a mark: its note text, its colour, or deletes it. */
function NoteEditor({
  editing,
  notes,
  onSaveNew,
  onUpdate,
  onDelete,
  onClose,
}: {
  editing: Editing;
  notes: PdfNotes;
  onSaveNew: (text: string) => void;
  onUpdate: (id: string, patch: Partial<Mark>) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}) {
  const mark = editing.kind === 'mark' ? notes.marks.find((m) => m.id === editing.id) : undefined;
  const [text, setText] = useState(mark?.text ?? '');
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // after the tap that opened it has finished (its focus change would win otherwise)
    const t = window.setTimeout(() => ref.current?.focus(), 30);
    return () => window.clearTimeout(t);
  }, []);
  if (editing.kind === 'mark' && !mark) return null;
  const save = () => {
    if (mark) {
      onUpdate(mark.id, { text: text.trim() || undefined });
      onClose();
    } else onSaveNew(text);
  };
  return (
    <div className="note-editor" role="dialog" aria-label={mark ? 'Editar marca' : 'Nota nueva'}>
      <div className="note-editor-card">
        <strong>{mark ? (mark.kind === 'note' ? 'Nota' : mark.kind === 'highlight' ? 'Resaltado' : 'Subrayado') : 'Nota nueva'}</strong>
        {mark?.quote && <p className="list-quote small">“{mark.quote}”</p>}
        <textarea
          ref={ref}
          value={text}
          rows={4}
          placeholder="Escribe una nota…"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose();
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save();
          }}
        />
        {mark && (
          <div className="tool-colors">
            {COLORS.map((c) => (
              <button
                key={c}
                className={`swatch${c === mark.color ? ' on' : ''}`}
                style={{ background: c }}
                onClick={() => onUpdate(mark.id, { color: c })}
                aria-label={`Color ${COLORS.indexOf(c) + 1}`}
                aria-pressed={c === mark.color}
              />
            ))}
          </div>
        )}
        <div className="note-editor-actions">
          {mark && (
            <button className="btn danger" onClick={() => onDelete(mark.id)}>
              Borrar
            </button>
          )}
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn primary" onClick={save}>
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}
