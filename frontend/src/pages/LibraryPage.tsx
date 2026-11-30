import { OpenWordAtlas } from '../components/phoneticsNavigation';
import { GrammarButton } from '../grammar/GrammarButton';
import { useDialogFocus } from '../hooks/useDialogFocus';
import React, { useEffect, useMemo, useState, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  Plus,
  Play,
  Search,
  Settings,
  Headphones,
  AlertCircle,
  RefreshCw,
  X,
  MoreHorizontal,
  Trash2,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { VideoSummaryDTO } from '../api/types';
import { VideoLoaderModal } from '../components/VideoLoaderModal';
import { useStudyStore } from '../stores/useStudyStore';

export interface LibraryPageProps {
  onSelectVideo: (videoId: number) => void;
  onNavigateToSettings?: () => void;
}
type Filter = 'all' | 'progress' | 'new' | 'completed';
const filters: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All videos' },
  { id: 'progress', label: 'In progress' },
  { id: 'new', label: 'Not started' },
  { id: 'completed', label: 'Completed' },
];
const isComplete = (v: VideoSummaryDTO) =>
  v.segment_count > 0 && v.completed_count >= v.segment_count;
const formatDuration = (s: number) =>
  `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(s % 60)
    .toString()
    .padStart(2, '0')}`;

export const LibraryPage: React.FC<LibraryPageProps> = ({
  onSelectVideo,
  onNavigateToSettings,
}) => {
  const openLab = React.useContext(OpenWordAtlas);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [pendingJobId, setPendingJobId] = useState<string | null>(() => localStorage.getItem('fluenttube_pending_job_id'));
  const [importVisit, setImportVisit] = useState(0);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [sort, setSort] = useState('recent');
  const [videoToRemove, setVideoToRemove] = useState<VideoSummaryDTO | null>(null);
  const [removeError, setRemoveError] = useState('');
  const queryClient = useQueryClient();
  const removeDialogRef = useRef<HTMLElement>(null);
  const removeVideo = useMutation({
    mutationFn: (id: number) => apiClient.deleteVideo(id),
    onSuccess: async (result) => {
      useStudyStore.getState().forgetVideo(result.video_id, result.segment_ids);
      queryClient.removeQueries({ queryKey: ['video', result.video_id] });
      setVideoToRemove(null);
      setRemoveError('');
      await queryClient.invalidateQueries({ queryKey: ['videos'] });
    },
    onError: (error) => setRemoveError(error instanceof Error ? error.message : 'We couldn’t remove this video. Try again.'),
  });
  useDialogFocus(removeDialogRef, Boolean(videoToRemove), () => {
    if (!removeVideo.isPending) setVideoToRemove(null);
  });
  const imports = useQuery({queryKey: ['imports'], queryFn: () => apiClient.getLocalImports()});
  const restored = useRef(false);
  function openJob(id: string | null) {
    setPendingJobId(id);
    setImportVisit(visit => visit + 1);
    setIsModalOpen(true);
    if (id) localStorage.setItem('fluenttube_pending_job_id', id);
  }
  useEffect(() => {
    if (restored.current || (!pendingJobId && !imports.data)) return;
    restored.current = true;
    const id = pendingJobId ?? imports.data?.find(job => job.status !== 'failed')?.id;
    if (id) openJob(id);
  }, [imports.data, pendingJobId]);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['videos'],
    queryFn: async () => {
      // Include every page in library search and progress totals.
      const first = await apiClient.getVideos(100, 0);
      const items = [...first.items];
      while (items.length < first.total) {
        const page = await apiClient.getVideos(100, items.length);
        if (!page.items.length) break;
        items.push(...page.items);
      }
      return { ...first, items };
    },
  });
  const videos = data?.items ?? [];
  const visibleVideos = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    const result = videos.filter(
      (v) =>
        `${v.title} ${v.channel ?? ''}`.toLocaleLowerCase().includes(q) &&
        (filter === 'all' ||
          (filter === 'completed' && isComplete(v)) ||
          (filter === 'new' && !v.completed_count && !v.last_segment_id) ||
          (filter === 'progress' &&
            !isComplete(v) &&
            Boolean(v.completed_count || v.last_segment_id)))
    );
    if (sort === 'title') result.sort((a, b) => a.title.localeCompare(b.title));
    if (sort === 'shortest')
      result.sort((a, b) => a.duration_seconds - b.duration_seconds);
    return result;
  }, [videos, search, filter, sort]);
  const [page,setPage] = useState(0);
  const [pageSize,setPageSize] = useState(6);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const size = () => {
      const available = window.innerHeight - (list.current?.getBoundingClientRect().top ?? 0) - 60;
      setPageSize(window.innerWidth >= 900 ? Math.max(1, Math.floor(available / 74)) : 6);
    };
    size(); window.addEventListener('resize',size);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : undefined;
    if (list.current?.parentElement) observer?.observe(list.current.parentElement);
    return () => {window.removeEventListener('resize',size);observer?.disconnect();};
  }, [Boolean(videos.length)]);
  useEffect(() => setPage(0),[search,filter,sort]);
  const pageCount = Math.max(1,Math.ceil(visibleVideos.length/pageSize));
  const currentPage = Math.min(page,pageCount-1);
  const resume = videos.find(v => !isComplete(v) && (v.last_segment_id || v.completed_count))
    ?? videos.find(v => !isComplete(v)) ?? videos[0];
  const openImport = () => openJob(null);

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <header className="border-b border-border-subtle bg-background/95 sticky top-0 z-30 backdrop-blur-xl">
        <div className="library-shell h-14 flex items-center justify-between gap-4">
          <a
            href="#/"
            className="flex items-center gap-3"
            aria-label="FluentTube home"
          >
            <span className="brand-mark">
              <Headphones size={23} />
            </span>
            <span className="library-wordmark text-lg font-bold tracking-tight">
              fluent<span className="text-accent">tube</span>

            </span>
          </a>
          <div className="library-actions flex items-center gap-2 sm:gap-4">{openLab && <button type="button" className="quiet-button" onClick={()=>openLab()}>Phonetics Lab</button>}
            <GrammarButton/>
            <button
              className="quiet-button"
              aria-label="Settings"
              onClick={
                onNavigateToSettings ??
                (() => {
                  window.location.hash = '#/settings';
                })
              }
            >
              <Settings size={18} />
              <span className="hidden sm:inline">Settings</span>
            </button>
            {videos.length > 0 && <button
              className="primary-button"
              aria-label="Import Video"
              onClick={openImport}
            >
              <Plus size={18} />
              <span>
                Import<span className="hidden sm:inline"> Video</span>
              </span>
            </button>}
          </div>
        </div>
      </header>
      <main id="main-content" className="library-shell library-workspace">
        <aside className="library-side">
        {resume && <section className="resume-strip" aria-label="Your next practice">
          <div><p className="eyebrow">Your next practice</p><h1>{resume.title}</h1>
            <p className="text-sm text-text-secondary">{resume.completed_count} of {resume.segment_count} sentences completed</p></div>
          <button className="primary-button" onClick={() => onSelectVideo(resume.id)}>
            {isComplete(resume) ? 'Review video' : resume.resume_position != null
              ? 'Continue · sentence ' + (resume.resume_position + 1) + ' of ' + resume.segment_count
              : resume.last_segment_id || resume.completed_count ? 'Continue studying' : 'Start practice'} <ArrowRight size={17}/></button>
        </section>}
        {Boolean(imports.data?.length) && <section aria-label="Saved imports" className="space-y-2"><h2 className="font-semibold">Saved imports</h2>
          {imports.data?.map(job => <button className="secondary-button" key={job.id} onClick={() => openJob(job.id)}>
            {job.title || 'Local video'} · {job.status === 'failed' ? 'Needs attention' : 'Processing'}</button>)}
        </section>}
        </aside>
        <section aria-label="Video library" className="space-y-5">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight">
                Your library
              </h2>
            </div>
            {videos.length > 0 && (
              <div className="flex flex-wrap gap-3 w-full sm:w-auto">
                <div className="relative flex-1 sm:w-64">
                  <Search
                    size={17}
                    className="absolute left-3 top-3.5 text-text-secondary"
                  />
                  <input
                    aria-label="Search videos"
                    placeholder="Search videos or channels"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="search-input pr-9"
                  />
                  {search && (
                    <button
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      className="absolute right-3 top-3.5 text-text-secondary"
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                <select
                  aria-label="Sort videos"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                  className="search-input w-auto"
                >
                  <option value="recent">Recently opened</option>
                  <option value="title">Title A–Z</option>
                  <option value="shortest">Shortest first</option>
                </select>
              </div>
            )}
          </div>
          {videos.length > 0 && (
            <div
              role="group"
              aria-label="Filter videos"
              className="library-filters"
            >
              {filters.map((f) => (
                <button
                  key={f.id}
                  aria-pressed={filter === f.id}
                  onClick={() => setFilter(f.id)}
                  className={`filter-chip ${filter === f.id ? 'filter-chip-active' : ''}`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          )}
          {isLoading && (
            <div
              role="status"
              className="grid gap-2"
            >
              <span className="sr-only">Loading your video library...</span>
              {[1, 2, 3].map((id) => (
                <div
                  key={id}
                  className="h-14 bg-surface rounded-2xl animate-pulse border border-border-subtle"
                />
              ))}
            </div>
          )}
          {isError && (
            <div role="alert" className="empty-panel">
              <AlertCircle className="text-danger mx-auto mb-3" />
              <h3 className="text-lg font-semibold">Unable to load library</h3>
              <p className="text-text-secondary mt-2 mb-5">
                We couldn’t reach your local server. Start the app with npm run
                dev, then try again.
              </p>
              <button
                className="secondary-button mx-auto"
                onClick={() => refetch()}
              >
                <RefreshCw size={16} />
                Retry Connection
              </button>
            </div>
          )}
          {!isLoading && !isError && videos.length === 0 && (
            <div className="empty-panel">
              <Headphones size={32} className="mx-auto text-accent mb-4" />
              <h3 className="text-xl font-semibold">
                Your study library is empty
              </h3>
              <p className="text-sm text-text-secondary mt-3 mb-6 max-w-md mx-auto leading-relaxed">
                Upload an MP4 or WebM file with English speech. FluentTube turns it into sentences for listening, dictation and speaking.
              </p>
              <button className="primary-button mx-auto" onClick={openImport}>
                <Plus size={17} />
                Import a video
              </button>
            </div>
          )}
          {!isLoading &&
            !isError &&
            videos.length > 0 &&
            visibleVideos.length === 0 && (
              <div className="empty-panel" role="status">
                <Search className="mx-auto text-text-secondary mb-3" />
                <h3 className="font-semibold">No videos match just yet</h3>
                <p className="text-sm text-text-secondary mt-2 mb-5">
                  Try another title, channel, or practice status.
                </p>
                <button
                  className="secondary-button mx-auto"
                  onClick={() => {
                    setSearch('');
                    setFilter('all');
                  }}
                >
                  Clear search and filters
                </button>
              </div>
            )}
          <div className="library-list" ref={list}>
            {!isError && visibleVideos.slice(currentPage*pageSize,(currentPage+1)*pageSize).map(v => {
              const pct = v.segment_count ? Math.round(100 * v.completed_count / v.segment_count) : 0;
              const started = Boolean(v.completed_count || v.last_segment_id);
              return <article key={v.id} className="library-row">
                {v.has_thumbnail && <img loading="lazy" className="library-thumb" alt="" src={apiClient.getThumbnailUrl(v.id)} />}
                <div className="min-w-0 flex-1"><h3 className="font-semibold truncate" title={v.title}>{v.title}</h3>
                  <p className="text-xs text-text-secondary flex flex-wrap gap-x-3 gap-y-1">
                    {v.channel && <span>{v.channel}</span>}<span>{formatDuration(v.duration_seconds)}</span>
                    <span>{v.completed_count} / {v.segment_count} sentences</span>
                    {v.source_type === 'unavailable' && <span>Media unavailable</span>}</p></div>
                <div className="row-progress" role="progressbar" aria-label={v.title + ' progress'} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
                  <span>{pct}%</span><progress max={100} value={pct}/></div>
                <button className="secondary-button row-action" onClick={() => onSelectVideo(v.id)}><Play size={14}/>{isComplete(v) ? 'Review Practice' : started ? 'Continue Practice' : 'Start Practice'}</button>
                <details className="relative"><summary className="quiet-button cursor-pointer" aria-label={'Options for ' + v.title}><MoreHorizontal size={18}/></summary>
                  <button className="row-menu" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); setRemoveError(''); setVideoToRemove(v); }}>Remove {v.title} from library</button></details>
              </article>;
            })}
          </div>
          {pageCount > 1 && <nav className="library-pages" aria-label="Library pages">
            <button className="quiet-button" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Previous</button>
            <span>{currentPage*pageSize+1}–{Math.min((currentPage+1)*pageSize,visibleVideos.length)} of {visibleVideos.length}</span>
            <button className="quiet-button" disabled={currentPage+1===pageCount} onClick={()=>setPage(currentPage+1)}>Next</button></nav>}
        </section>
      </main>
      <VideoLoaderModal
        key={importVisit}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialJobId={pendingJobId}
        onSuccess={(id) => {
          setIsModalOpen(false);
          setPendingJobId(null);
          onSelectVideo(id);
        }}
      />
      {videoToRemove && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onMouseDown={(event) => { if (event.target === event.currentTarget && !removeVideo.isPending) setVideoToRemove(null); }}>
          <section ref={removeDialogRef} role="alertdialog" aria-modal="true" aria-labelledby="remove-video-title" aria-describedby="remove-video-description" className="w-full max-w-md rounded-2xl border border-border-subtle bg-surface p-6 shadow-2xl">
            <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl bg-danger/10 text-danger"><Trash2 size={20} /></div>
            <h2 id="remove-video-title" className="text-xl font-semibold">Remove this video?</h2>
            <p id="remove-video-description" className="mt-3 text-sm leading-relaxed text-text-secondary"><span className="font-medium text-text-primary">{videoToRemove.title}</span> and its practice history will be permanently removed from your library{videoToRemove.source_type === 'local' ? ', including the copy stored by this app' : ''}. This cannot be undone.</p>
            {removeError && <p role="alert" className="mt-4 text-sm text-danger">{removeError}</p>}
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button type="button" className="secondary-button justify-center" onClick={() => { setVideoToRemove(null); setRemoveError(''); }} disabled={removeVideo.isPending}>Keep video</button>
              <button type="button" className="inline-flex items-center justify-center gap-2 rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-background hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger disabled:opacity-60" onClick={() => removeVideo.mutate(videoToRemove.id)} disabled={removeVideo.isPending}>
                <Trash2 size={16} />
                {removeVideo.isPending ? 'Removing…' : 'Remove video'}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
