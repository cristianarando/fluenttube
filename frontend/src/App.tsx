import React, { useState, useEffect } from 'react';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from './api/queryClient';
import { LibraryPage } from './pages/LibraryPage';
import { StudyPage } from './pages/StudyPage';
import { OpenWordAtlas, type WordReading } from './components/phoneticsNavigation';
import { useStudyStore } from './stores/useStudyStore';
import { OpenGrammar } from './grammar/GrammarButton';
const GrammarReader = React.lazy(() => import('./grammar/GrammarReader'));
const PhoneticsLab = React.lazy(() => import('./components/PhoneticsLab').then(m => ({ default: m.PhoneticsLab })));
const SettingsPage = React.lazy(() => import('./pages/SettingsPage').then(m => ({ default: m.SettingsPage })));

type ViewState =
  | { type: 'library' }
  | { type: 'study'; videoId: number }
  | { type: 'settings' };

function parseHashRoute(): ViewState {
  const hash = window.location.hash;
  if (hash === '#/settings') {
    return { type: 'settings' };
  }
  const match = hash.match(/^#\/study\/(\d+)$/);
  if (match) {
    const videoId = parseInt(match[1], 10);
    if (!isNaN(videoId)) {
      return { type: 'study', videoId };
    }
  }
  return { type: 'library' };
}

export const AppContent: React.FC = () => {
  const [workspace, setWorkspace] = useState<'phonetics'|'grammar'|null>(null);
  const trigger = React.useRef<HTMLElement | null>(null);
  const [reading, setReading] = useState<WordReading>();
  const isRecording = useStudyStore(state => state.isRecording);
  const [currentView, setCurrentView] = useState<ViewState>(parseHashRoute);

  useEffect(() => {
    const handleHashChange = () => {
      setCurrentView(parseHashRoute());
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const navigateToStudy = (videoId: number) => {
    window.location.hash = `#/study/${videoId}`;
    setCurrentView({ type: 'study', videoId });
  };

  const navigateToLibrary = () => {
    window.location.hash = '#/';
    setCurrentView({ type: 'library' });
  };

  const navigateToSettings = () => {
    window.location.hash = '#/settings';
    setCurrentView({ type: 'settings' });
  };

  function openReference(kind: 'phonetics'|'grammar', opener: HTMLElement | null) {
    if (isRecording) return;
    document.querySelectorAll<HTMLMediaElement>('video,audio').forEach(media => { if (!media.paused) media.pause(); });
    trigger.current=opener;
    setWorkspace(kind);
  }
  function openLab(word?: WordReading) {
    setReading(word);
    openReference('phonetics', document.activeElement as HTMLElement | null);
  }
  function closeReference() {
    setWorkspace(null);
    requestAnimationFrame(()=>{ if (trigger.current?.isConnected) trigger.current.focus({preventScroll:true}); });
  }
  const returnLabel =
    currentView.type === 'library'
      ? 'Return to library'
      : currentView.type === 'settings'
      ? 'Return to settings'
      : 'Return to study';

  return <OpenWordAtlas.Provider value={isRecording ? null : openLab}><OpenGrammar.Provider value={opener=>openReference('grammar',opener)}>
    <div ref={node => { if (node) node.inert = workspace!==null; }}>
    {currentView.type === 'study' ? <StudyPage key={currentView.videoId} suspended={workspace!==null} videoId={currentView.videoId} onBackToLibrary={navigateToLibrary} />
      : currentView.type === 'settings' ? <React.Suspense fallback={<p role="status" className="min-h-screen flex items-center justify-center bg-background text-sm text-text-secondary">Opening Settings…</p>}><SettingsPage onBackToLibrary={navigateToLibrary} /></React.Suspense>
      : <LibraryPage onSelectVideo={navigateToStudy} onNavigateToSettings={navigateToSettings} />}
    </div>
    {workspace==='phonetics' && <React.Suspense fallback={<p role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-background text-sm text-text-secondary">Opening Phonetics Lab…</p>}><PhoneticsLab reading={reading} returnLabel={returnLabel} onClose={closeReference} /></React.Suspense>}
    {workspace==='grammar' && <React.Suspense fallback={<p role="status" className="fixed inset-0 z-50 flex items-center justify-center bg-background text-sm text-text-secondary">Opening Grammar…</p>}><GrammarReader onClose={closeReference}/></React.Suspense>}
  </OpenGrammar.Provider></OpenWordAtlas.Provider>;
};

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <AppContent />
    </QueryClientProvider>
  );
};

export default App;
