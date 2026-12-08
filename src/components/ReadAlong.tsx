/**
 * Read-along panel: shows the media's `<name>.pdf` (the narrated text from Kokoromake) beside the
 * video / audio. Free scrolling, never follows playback on its own; "Current chapter" jumps to the
 * page where the playing chapter starts (from the PDF's bookmarks, else by finding the title text).
 *
 * pdf.js (legacy build, for older Safari) is bundled and loaded only when the panel opens; its
 * worker is a bundled asset, so it works offline once the service worker has cached it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { Icon } from './Icons';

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
const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3];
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

export function ReadAlong({ getPdf, docKey, chapterTitles, chapterIdx, onClose, title }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(() => Number(localStorage.getItem('readZoom')) || 1);
  const [page, setPage] = useState(0);
  const [chSpots, setChSpots] = useState<Spot[]>([]);
  /** Where the reader is: page index + fraction into it. Kept across resizes and zoom changes. */
  const anchor = useRef<{ page: number; frac: number } | null>(null);
  const placed = useRef(false);

  // ---------- load ----------
  useEffect(() => {
    let cancelled = false;
    let task: { destroy(): Promise<void> } | null = null;
    setDoc(null);
    setSizes([]);
    setError(null);
    placed.current = false;
    (async () => {
      const [lib, file] = await Promise.all([loadPdfJs(), getPdf()]);
      if (cancelled) return;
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
      if (!cancelled) setError(`Couldn't open the PDF${e instanceof Error && e.message ? `: ${e.message}` : ''}.`);
    });
    return () => {
      cancelled = true;
      void task?.destroy(); // also stops the worker
    };
  }, [getPdf]);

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
  const pageW = Math.max(100, Math.floor((width - 2 * PAD - 1) * zoom));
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

  const changeZoom = (dir: 1 | -1) => {
    const i = ZOOMS.findIndex((z) => z >= zoom - 0.001);
    const z = ZOOMS[Math.min(ZOOMS.length - 1, Math.max(0, (i < 0 ? 0 : i) + dir))];
    setZoom(z);
    localStorage.setItem('readZoom', String(z));
  };

  const curCh = chSpots[chapterIdx];

  return (
    <aside
      className="reader"
      aria-label="Read along"
      // Keep pointer and key events away from the player (tap = play/pause, arrows = seek/volume).
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      <header className="reader-bar">
        {title && (
          <>
            <button className="icon-btn" onClick={onClose} aria-label="Back">
              <Icon name="back" />
            </button>
            <span className="doc-title">{title}</span>
          </>
        )}
        <span className="reader-page muted small" aria-live="off">
          {sizes.length ? `p. ${page + 1}/${sizes.length}` : error ? '' : 'Loading…'}
        </span>
        {!title && <div className="spacer" />}
        {curCh && curCh.page >= 0 && (
          <button className="btn reader-now" onClick={() => scrollToPage(curCh.page, curCh.frac, true)} title="Jump to the chapter that is playing">
            Current chapter
          </button>
        )}
        <button className="icon-btn" onClick={() => changeZoom(-1)} disabled={zoom <= ZOOMS[0]} aria-label="Smaller text" title="Smaller">
          −
        </button>
        <button
          className="icon-btn"
          onClick={() => changeZoom(1)}
          disabled={zoom >= ZOOMS[ZOOMS.length - 1]}
          aria-label="Larger text"
          title="Larger"
        >
          +
        </button>
        {!title && (
          <button className="icon-btn" onClick={onClose} aria-label="Close read along" title="Close">
            <Icon name="close" />
          </button>
        )}
      </header>
      <div className="reader-scroll" ref={scrollRef} onScroll={onScroll} tabIndex={0} style={{ overflowX: zoom > 1 ? 'auto' : 'hidden' }}>
        {error ? (
          <p className="reader-msg">{error}</p>
        ) : (
          <div className="reader-pages" style={{ height: totalH, width: pageW + 2 * PAD }}>
            {doc &&
              width > 0 &&
              layout.map((l, i) => (
                <PdfPage key={i} doc={doc} index={i} top={l.top} width={pageW} height={l.h} root={scrollRef} />
              ))}
          </div>
        )}
      </div>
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
}: {
  doc: PDFDocumentProxy;
  index: number;
  top: number;
  width: number;
  height: number;
  root: React.RefObject<HTMLDivElement | null>;
}) {
  const boxRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [near, setNear] = useState(false);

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
      const maxPx = 6e6;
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

  return (
    <div ref={boxRef} className="reader-page-box" style={{ top, width, height }} aria-label={`Page ${index + 1}`}>
      <canvas ref={canvasRef} />
    </div>
  );
}
