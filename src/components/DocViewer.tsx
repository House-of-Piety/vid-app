/**
 * A document on its own: a PDF (the read-along text) full screen, or a practice page (.html).
 *
 * Practice pages run in a sandboxed iframe with an opaque origin (no `allow-same-origin`), so their
 * scripts can't reach the app's storage (resume data, the GitHub token). Such a frame has no
 * localStorage of its own, so a small shim stands in for it and hands every change to the app,
 * which keeps it per page under `practice:<name>`: progress survives reopening.
 */
import { useEffect, useRef, useState } from 'react';
import type { NamedFile } from '../lib/media';
import { formatBytes, isHtmlName, isImageName, isPdfName, isTextName, kindLabel } from '../lib/media';
import { saveFile } from '../lib/zipMedia';
import { displayTitle } from '../lib/cover';
import { ReadAlong } from './ReadAlong';
import { Icon } from './Icons';

export function DocViewer({ doc, onClose }: { doc: NamedFile; onClose: () => void }) {
  if (isPdfName(doc.name)) {
    return (
      <div className="doc-view">
        <ReadAlong getPdf={doc.get} docKey={`doc:${doc.folder}/${doc.name}`} chapterTitles={[]} chapterIdx={0} onClose={onClose} title={displayTitle(doc.name)} />
      </div>
    );
  }
  if (isHtmlName(doc.name)) return <PracticeView doc={doc} onClose={onClose} />;
  return <FileView doc={doc} onClose={onClose} />;
}

/** Images and text shown in the app; anything else (Word, slides…) can be saved to the device. */
function FileView({ doc, onClose }: { doc: NamedFile; onClose: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    let u: string | null = null;
    let cancelled = false;
    void doc.get().then(async (f) => {
      if (cancelled) return;
      if (isImageName(doc.name)) setUrl((u = URL.createObjectURL(f)));
      else if (isTextName(doc.name)) setText(await f.text());
    });
    return () => {
      cancelled = true;
      if (u) URL.revokeObjectURL(u);
    };
  }, [doc]);
  async function save() {
    try {
      const r = await saveFile(await doc.get());
      setNote(r === 'cancelled' ? null : r === 'shared' ? 'Compartido.' : 'Guardado.');
    } catch (e) {
      setNote(`No se pudo guardar: ${e instanceof Error ? e.message : e}`);
    }
  }
  return (
    <div className="doc-view">
      <header className="doc-bar">
        <button className="icon-btn" onClick={onClose} aria-label="Volver">
          <Icon name="back" />
        </button>
        <span className="doc-title">{doc.name}</span>
        <button className="icon-btn" onClick={() => void save()} aria-label="Guardar en el dispositivo" title="Guardar en el dispositivo (Archivos / Descargas)">
          <Icon name="download" />
        </button>
      </header>
      {url ? (
        <div className="file-view">
          <img src={url} alt={doc.name} />
        </div>
      ) : text !== null ? (
        <pre className="file-view text">{text}</pre>
      ) : (
        <div className="file-view other">
          <Icon name="file" size={48} />
          <p>
            {kindLabel(doc.name)} · {formatBytes(doc.size)}
          </p>
          <p className="muted small">La app no puede mostrar este tipo de archivo. Guárdalo en el dispositivo y ábrelo allí.</p>
          <button className="btn primary" onClick={() => void save()}>
            <Icon name="download" size={18} /> Guardar en el dispositivo
          </button>
        </div>
      )}
      {note && <p className="muted small file-note">{note}</p>}
    </div>
  );
}

const storeKey = (doc: NamedFile) => `practice:${doc.name.normalize('NFC').toLowerCase()}`;

/** Runs first inside the page: localStorage / sessionStorage stand-ins (the sandbox has none). */
function shim(initial: Record<string, string>): string {
  const data = JSON.stringify(initial).replace(/</g, '\\u003c');
  return `<script>(function(){
var data=${data};
function mk(d,save){return{
getItem:function(k){k=String(k);return Object.prototype.hasOwnProperty.call(d,k)?d[k]:null},
setItem:function(k,v){d[String(k)]=String(v);save()},
removeItem:function(k){delete d[String(k)];save()},
clear:function(){for(var k in d)delete d[k];save()},
key:function(i){var ks=Object.keys(d);return i<ks.length?ks[i]:null},
get length(){return Object.keys(d).length}}}
var send=function(){try{parent.postMessage({practiceStore:data},'*')}catch(e){}};
try{Object.defineProperty(window,'localStorage',{value:mk(data,send),configurable:true})}catch(e){}
try{Object.defineProperty(window,'sessionStorage',{value:mk({},function(){}),configurable:true})}catch(e){}
})();</script>`;
}

function PracticeView({ doc, onClose }: { doc: NamedFile; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      let saved: Record<string, string> = {};
      try {
        saved = JSON.parse(localStorage.getItem(storeKey(doc)) ?? '{}') as Record<string, string>;
      } catch {
        /* start fresh */
      }
      // iPhone (WebKit) never starts lazy images inside this sandboxed srcdoc frame: photos stayed blank (User, 2026-12-16)
      const text = (await (await doc.get()).text()).replace(/\sloading\s*=\s*["']?lazy["']?/gi, '');
      const s = shim(saved);
      const withShim = /<head[^>]*>/i.test(text) ? text.replace(/<head[^>]*>/i, (h) => h + s) : s + text;
      if (!cancelled) setHtml(withShim);
    })().catch((e: unknown) => !cancelled && setError(`No se pudo abrir la página: ${e instanceof Error ? e.message : e}`));
    return () => {
      cancelled = true;
    };
  }, [doc]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow) return;
      const store = (e.data as { practiceStore?: unknown } | null)?.practiceStore;
      if (!store || typeof store !== 'object') return;
      const json = JSON.stringify(store);
      if (json.length > 2_000_000) return; // something is wrong; don't fill the app's storage
      try {
        localStorage.setItem(storeKey(doc), json);
      } catch {
        /* storage full */
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [doc]);

  return (
    <div className="doc-view practice-view">
      <header className="doc-bar">
        <button className="icon-btn" onClick={onClose} aria-label="Volver">
          <Icon name="back" />
        </button>
        <span className="doc-title">
          <span className="type-chip type-practice">
            <Icon name="practice" size={14} /> Práctica
          </span>{' '}
          {displayTitle(doc.name)}
        </span>
      </header>
      {error ? (
        <p className="reader-msg">{error}</p>
      ) : (
        html !== null && (
          <iframe
            ref={frame}
            title={displayTitle(doc.name)}
            className="practice-frame"
            sandbox="allow-scripts allow-forms allow-modals"
            srcDoc={html}
          />
        )
      )}
    </div>
  );
}
