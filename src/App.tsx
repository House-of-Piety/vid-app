import { useCallback, useEffect, useState } from 'react';
import type { MediaItem, NamedFile } from './lib/media';
import { DocViewer } from './components/DocViewer';
import { Home } from './components/Home';
import { Player } from './components/Player';
import { Help } from './components/Help';
import { UpdatePrompt } from './components/UpdatePrompt';
import { VRSettingsScreen } from './components/VRSettingsScreen';
import { Study } from './components/Study';
import { Shorts } from './components/Shorts';
import { TabBar, type Tab } from './components/TabBar';
import { Settings } from './components/Settings';
import type { Playlist } from './lib/playlist';
import type { Quiz } from './lib/quiz/types';

type Screen =
  | { name: 'home' }
  | { name: 'player'; item: MediaItem; startAt?: number; playlist?: Playlist }
  | { name: 'help' }
  | { name: 'doc'; doc: NamedFile }
  | { name: 'vr-settings' }
  | { name: 'study'; quiz: Quiz; warnings: string[]; item?: MediaItem; playlist?: Playlist };

export function App() {
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [dropped, setDropped] = useState<File[] | null>(null);
  const [dragging, setDragging] = useState(false);
  const [tab, setTabState] = useState<Tab>(() => {
    const t = localStorage.getItem('tab') as Tab | null;
    return t === 'search' || t === 'device' || t === 'settings' ? t : 'home'; // Shorts never opens by itself
  });
  const [shortsOn, setShortsOn] = useState(false);
  const setTab = useCallback((t: Tab) => {
    if (t === 'shorts') setShortsOn(true);
    else localStorage.setItem('tab', t);
    setTabState(t);
    window.scrollTo({ top: 0 });
  }, []);

  // Browser back button returns to the library.
  const go = useCallback((s: Screen) => {
    if (s.name !== 'home') history.pushState({ screen: s.name }, '');
    setScreen(s);
  }, []);
  const back = useCallback(() => {
    if (history.state?.screen) history.back();
    else setScreen({ name: 'home' });
  }, []);
  useEffect(() => {
    const onPop = () => setScreen({ name: 'home' });
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Drag-and-drop anywhere (PC).
  useEffect(() => {
    let depth = 0;
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files');
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      depth++;
      setDragging(true);
    };
    const leave = () => {
      depth = Math.max(0, depth - 1);
      if (!depth) setDragging(false);
    };
    const over = (e: DragEvent) => hasFiles(e) && e.preventDefault();
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      depth = 0;
      setDragging(false);
      const files = [...(e.dataTransfer?.files ?? [])];
      if (files.length) {
        setDropped(files);
        setScreen({ name: 'home' });
        setTab('device');
      }
    };
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('dragover', over);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('dragover', over);
      window.removeEventListener('drop', drop);
    };
  }, []);

  return (
    <>
      {/* Home stays mounted so opened files and the scanned library survive visits to other screens. */}
      <div hidden={screen.name !== 'home' || tab === 'shorts' || tab === 'settings'} className="with-tabbar">
        <Home
          tab={tab === 'shorts' || tab === 'settings' ? 'home' : tab}
          visible={screen.name === 'home' && tab !== 'shorts' && tab !== 'settings'}
          onOpen={(item) => go({ name: 'player', item })}
          onPlayAll={(playlist, item) => go({ name: 'player', item, playlist })}
          onOpenDoc={(doc) => go({ name: 'doc', doc })}
          onHelp={() => go({ name: 'help' })}
          onVRSettings={() => go({ name: 'vr-settings' })}
          onStudy={(quiz, warnings, item) => go({ name: 'study', quiz, warnings, item })}
          dropped={dropped}
          onDroppedHandled={() => setDropped(null)}
        />
      </div>
      <div hidden={screen.name !== 'home' || tab !== 'settings'} className="with-tabbar">
        <Settings
          visible={screen.name === 'home' && tab === 'settings'}
          onHelp={() => go({ name: 'help' })}
          onVRSettings={() => go({ name: 'vr-settings' })}
        />
      </div>
      {shortsOn && (
        <Shorts
          visible={screen.name === 'home' && tab === 'shorts'}
          onOpen={(item, startAt) => go({ name: 'player', item, startAt })}
          onHome={() => setTab('home')}
        />
      )}
      {screen.name === 'home' && <TabBar tab={tab} onTab={setTab} />}
      {screen.name === 'player' && (
        <Player
          key={`${screen.item.id}|${screen.startAt ?? ''}|${screen.playlist?.title ?? ''}`}
          item={screen.item}
          startAt={screen.startAt}
          playlist={screen.playlist}
          onClose={back}
          onStudy={(quiz, warnings, item) => go({ name: 'study', quiz, warnings, item, playlist: screen.playlist })}
        />
      )}
      {screen.name === 'study' && (
        <Study
          key={screen.quiz.id}
          quiz={screen.quiz}
          warnings={screen.warnings}
          onClose={back}
          onWatch={screen.item ? (t) => setScreen({ name: 'player', item: screen.item!, startAt: t, playlist: screen.playlist }) : undefined}
        />
      )}
      {screen.name === 'help' && <Help onClose={back} />}
      {screen.name === 'doc' && <DocViewer key={`${screen.doc.folder}/${screen.doc.name}`} doc={screen.doc} onClose={back} />}
      {screen.name === 'vr-settings' && <VRSettingsScreen onClose={back} />}
      {dragging && <div className="drop-overlay">Drop audio/video files (and their .vtt files)</div>}
      <UpdatePrompt />
    </>
  );
}
