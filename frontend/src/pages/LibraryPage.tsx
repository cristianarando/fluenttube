import { readPendingImport, rememberImport } from '../utils/pendingImport';
import { OpenWordAtlas } from '../components/phoneticsNavigation';
import { GrammarButton } from '../grammar/GrammarButton';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import React, { useEffect, useMemo, useState, useRef } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  ChartNoAxesColumn,
  CalendarDays,
  Library,
  RotateCcw,
  Plus,
  Play,
  Search,
  Settings,
  Headphones,
  AlertCircle,
  RefreshCw,
  X,
  Trash2,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { VideoSummaryDTO } from '../api/types';
import { VideoLoaderModal } from '../components/VideoLoaderModal';
import { AdvancedPractice } from '../components/InterviewPractice';
import { LearningProgress } from '../components/LearningProgress';
import { TodayReview } from '../components/TodayReview';
import { useStudyStore } from '../stores/useStudyStore';

const sections = [
  { id: 'today', label: 'Today', href: '#/', icon: CalendarDays },
  { id: 'library', label: 'Library', href: '#/library', icon: Library },
  { id: 'progress', label: 'Progress', href: '#/progress', icon: ChartNoAxesColumn },
] as const;

export type LibrarySection = typeof sections[number]['id'];

export interface LibrarySnapshot {
  section: LibrarySection;
  search: string;
  filter: Filter;
  sort: 'recent' | 'title' | 'shortest';
  page: number;
  pageSize: number;
  scroll: number;
  videoId?: number;
}
export interface LibraryPageProps {
  location?: React.MutableRefObject<LibrarySnapshot | undefined>;
  section?: LibrarySection;
  onSelectVideo: (videoId: number) => void;
  onNavigateToSettings?: () => void;
}
type Filter = 'all' | 'progress' | 'new' | 'completed';
const filters: { value: Filter; label: string }[] = [
  { value: 'all', label: 'All videos' },
  { value: 'progress', label: 'In progress' },
  { value: 'new', label: 'Not started' },
  { value: 'completed', label: 'Completed' },
];
const sortOptions = [
  { value: 'recent', label: 'Recent' },
  { value: 'title', label: 'A–Z' },
  { value: 'shortest', label: 'Shortest' },
] as const;
const isComplete = (v: VideoSummaryDTO) =>
  v.segment_count > 0 && v.completed_count >= v.segment_count;
const formatDuration = (s: number) =>
  `${Math.floor(s / 60)
    .toString()
    .padStart(2, '0')}:${Math.floor(s % 60)
    .toString()
    .padStart(2, '0')}`;

export const LibraryPage: React.FC<LibraryPageProps> = ({
  section = 'today',
  location,
  onSelectVideo,
  onNavigateToSettings,
}) => {
  const openLab = React.useContext(OpenWordAtlas);
  const main = useRef<HTMLElement>(null);
  const previousSection = useRef(section);
  useEffect(() => {
    if (previousSection.current !== section) {
      previousSection.current = section;
      main.current?.focus({ preventScroll: true });
      document.documentElement.scrollTop = 0;
    }
  }, [section]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [initialImport] = useState(readPendingImport);
  const [pendingJobId, setPendingJobId] = useState(initialImport ?? null);
  const [importVisit, setImportVisit] = useState(0);
  const [saved] = useState(() => location?.current);
  const [search, setSearch] = useState(saved?.search ?? '');
  const [filter, setFilter] = useState<Filter>(saved?.filter ?? 'all');
  const [sort, setSort] = useState<LibrarySnapshot['sort']>(saved?.sort ?? 'recent');
  const [videoToRemove, setVideoToRemove] = useState<VideoSummaryDTO | null>(null);
  const [removeError, setRemoveError] = useState('');
  const queryClient = useQueryClient();
  const removeVideo = useMutation({
    mutationFn: (id: number) => apiClient.deleteVideo(id),
    onSuccess: async (result) => {
      useStudyStore.getState().forgetVideo(result.video_id, result.segment_ids);
      queryClient.removeQueries({ queryKey: ['video', result.video_id] });
      void queryClient.invalidateQueries({ queryKey: ['reviews'] });
      setVideoToRemove(null);
      setRemoveError('');
      await queryClient.invalidateQueries({ queryKey: ['videos'] });
    },
    onError: (error) => setRemoveError(error instanceof Error ? error.message : 'We couldn’t remove this video. Try again.'),
  });
  const imports = useQuery({queryKey: ['imports'], queryFn: () => apiClient.getLocalImports()});
  const restored = useRef(false);
  function openJob(id: string | null) {
    setPendingJobId(id);
    setImportVisit(visit => visit + 1);
    setIsModalOpen(true);
    if (id) rememberImport(id);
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
  const [page,setPage] = useState(saved?.page ?? 0);
  const [pageSize,setPageSize] = useState(saved?.pageSize ?? 6);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const size = () => {
      const available = window.innerHeight - (list.current ? list.current.getBoundingClientRect().top + window.scrollY : 0) - 60;
      setPageSize(window.innerWidth >= 900 ? Math.max(3, Math.floor(available / 74)) : 6);
    };
    size(); window.addEventListener('resize',size);
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(size) : undefined;
    if (list.current?.parentElement) observer?.observe(list.current.parentElement);
    return () => {window.removeEventListener('resize',size);observer?.disconnect();};
  }, [Boolean(videos.length), section]);
  const filtersKey = JSON.stringify([search, filter, sort]);
  const previousFilters = useRef(filtersKey);
  useEffect(() => {
    if (previousFilters.current !== filtersKey) setPage(0);
    previousFilters.current = filtersKey;
  },[filtersKey]);
  const pageCount = Math.max(1,Math.ceil(visibleVideos.length/pageSize));
  const currentPage = Math.min(page,pageCount-1);
  function rememberLocation(videoId?: number) {
    if (location) location.current = {
      section, search, filter, sort, page: currentPage, pageSize, scroll: window.scrollY, videoId,
    };
  }
  function selectVideo(id: number) {
    rememberLocation(id);
    onSelectVideo(id);
  }
  const returned = useRef(false);
  React.useLayoutEffect(() => {
    if (!saved || returned.current || section !== saved.section || !data) return;
    const row = visibleVideos.findIndex(v => v.id === saved.videoId);
    if (row !== -1 && Math.floor(row / pageSize) !== currentPage) {
      setPage(Math.floor(row / pageSize));
      return;
    }
    const frame = requestAnimationFrame(() => {
      returned.current = true;
      const target = main.current?.querySelector<HTMLElement>('[data-video="' + saved.videoId + '"]') ?? main.current;
      document.documentElement.scrollTop = saved.scroll;
      target?.focus({preventScroll:true});
      if (target && target !== main.current) {
        const rect = target.getBoundingClientRect();
        if (rect.top < 110 || rect.bottom > window.innerHeight) target.scrollIntoView?.({block:'center'});
      }
    });
    return () => cancelAnimationFrame(frame);
  },[saved, data, section, currentPage, pageSize, visibleVideos]);
  const playable = videos.filter(v => v.source_type !== 'unavailable' && v.segment_count > 0);
  const resume = playable.find(v => !isComplete(v) && (v.last_segment_id || v.completed_count))
    ?? playable.find(v => !isComplete(v)) ?? playable[0];
  const openImport = () => openJob(null);

  return (
    <div className="min-h-screen bg-background text-text-primary">
      <header className="border-b border-border-subtle bg-background/95 sticky top-0 z-30 backdrop-blur-xl">
        <div className="library-shell home-header">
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
          <nav className="learning-nav" aria-label="Learning">
            {sections.map(({ id, label, href, icon: Icon }) =>
              <a key={id} href={href} aria-current={section === id ? 'page' : undefined}>
                <Icon size={16}/>{label}
              </a>)}
          </nav>
          <div className="library-actions flex items-center">{openLab && <button type="button" className="quiet-button min-h-[40px] whitespace-nowrap" onClick={()=>openLab()}>Phonetics Lab</button>}
            <span className="[&>button]:min-h-[40px] [&>button]:whitespace-nowrap"><GrammarButton/></span>
            <button
              className="quiet-button min-h-[40px] min-w-[40px] justify-center"
              aria-label="Settings"
              onClick={
                onNavigateToSettings ? () => {rememberLocation();onNavigateToSettings();} :
                (() => {
                  window.location.hash = '#/settings';
                })
              }
            >
              <Settings size={18} />
              <span className="hidden sm:inline">Settings</span>
            </button>
          </div>
        </div>
      </header>
      <main id="main-content" className="library-shell library-workspace" tabIndex={-1} ref={main}>
        {initialImport === undefined && <p role="status" className="text-sm text-amber-300">
          Browser storage is disabled. Drafts and preferences may be lost when you reload.
        </p>}
        {section === 'today' && <>
          <div className="daily-practice">
            <section className="resume-strip" aria-label="Your next practice">
              <div className="sound-pattern" aria-hidden="true">
                {Array.from({length: 39}, (_, i) =>
                  <i key={i} style={{height: (9 + 80 * Math.sin(i * .41) ** 2 * Math.sin(i * .12) ** 2) + '%'}}/>)}
              </div>
              {resume ? <>
                <div><p className="eyebrow">VIDEO PRACTICE</p><h1>{resume.title}</h1>
                  <p className="text-sm text-text-secondary">{resume.completed_count} of {resume.segment_count} sentences completed</p>
                </div>
                <button className="primary-button" onClick={() => {rememberLocation();onSelectVideo(resume.id);}}>
                  {isComplete(resume) ? 'Review video' : resume.resume_position != null
                    ? 'Continue · sentence ' + (resume.resume_position + 1) + ' of ' + resume.segment_count
                    : resume.last_segment_id || resume.completed_count ? 'Continue studying' : 'Start practice'} <ArrowRight size={17}/>
                </button>
              </> : <div>
                <p className="eyebrow">TODAY’S PRACTICE</p>
                <h1>Advanced English</h1>
                <p className="text-sm text-text-secondary max-w-md">Writing &amp; speaking · B2, C1 and C2</p>
              </div>}
            </section>
            <section className="daily-review">
              <h2><RotateCcw size={19}/> Spaced review</h2>
              <p>{videos.length ? 'Recall a saved sentence, then try the expression in another clip.'
                : 'Save a phrase during video practice. Come back here to review it when it’s due.'}</p>
              {videos.length > 0 && <TodayReview videos={videos}/>}
            </section>
          </div>
          <AdvancedPractice/>
        </>}
        {section === 'progress' && data && !isError && <LearningProgress videos={videos}/>}
        {(section !== 'progress' || isError || isLoading) && <>
        {Boolean(imports.data?.length) && <section aria-label="Saved imports" className="space-y-2"><h2 className="font-semibold">Saved imports</h2>
          {imports.data?.map(job => <button className="secondary-button" key={job.id} onClick={() => openJob(job.id)}>
            {job.title || 'Local video'} · {job.status === 'failed' ? 'Needs attention' : 'Processing'}</button>)}
        </section>}
        <section aria-label="Video library" className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            {section === 'library'
              ? <h1 className="text-2xl font-semibold">Your library</h1>
              : <h2 className="text-xl font-semibold">Your library</h2>}
            {videos.length > 0 && (
              <span className="mr-auto text-xs font-mono text-text-secondary">
                {visibleVideos.length === videos.length
                  ? `${videos.length} ${videos.length === 1 ? 'video' : 'videos'}`
                  : `${visibleVideos.length} of ${videos.length} videos`}
              </span>
            )}
            {videos.length > 0 && <button className="primary-button" aria-label="Import Video" onClick={openImport}>
              <Plus size={16}/> Import video
            </button>}
          </div>
          {videos.some(v => v.source_type === 'unavailable') && <p className="text-sm text-amber-300" role="status">
            Missing video files. Restore a backup to keep your history. Importing again creates a separate lesson.
          </p>}
          {videos.length > 0 && (
            <div className="library-toolbar">
              <ChoiceGroup
                label="Filter videos"
                size="sm"
                value={filter}
                options={filters}
                onChange={setFilter}
                className="library-filter-group"
              />
              <div className="flex flex-wrap items-center gap-2 flex-1 justify-end min-w-[240px]">
                <div className="relative flex-1 min-w-[180px] max-w-xs">
                  <Search
                    size={15}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary pointer-events-none"
                  />
                  <input
                    aria-label="Search videos"
                    placeholder="Search videos…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    className="search-input min-h-[36px] py-1.5 pl-9 pr-8"
                  />
                  {search && (
                    <button
                      type="button"
                      onClick={() => setSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-text-secondary hover:text-white"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
                <ChoiceGroup
                  label="Sort videos"
                  size="sm"
                  value={sort}
                  options={sortOptions}
                  onChange={setSort}
                />
              </div>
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
                Upload an MP4 or WebM file with English speech. Choose a clip you have permission to use.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 [&>button]:sm:w-auto">
                <button className="primary-button" onClick={openImport}>
                  <Plus size={17} /> Import a video
                </button>
              </div>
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
              const remaining = Math.max(0, v.segment_count - v.completed_count);
              const isUpNext = resume?.id === v.id;
              return <article key={v.id} className={`library-row${isUpNext ? ' border-accent/40' : ''}`}>
                {v.has_thumbnail && <img loading="lazy" className="library-thumb" alt="" src={apiClient.getThumbnailUrl(v.id)} />}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <h3 className="font-semibold truncate" title={v.title}>{v.title}</h3>
                    {isUpNext && <span className="shrink-0 rounded-full border border-accent/40 bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent">Up next</span>}
                  </div>
                  <p className="text-xs text-text-secondary flex flex-wrap gap-x-3 gap-y-1">
                    {v.channel && <span>{v.channel}</span>}<span>{formatDuration(v.duration_seconds)}</span>
                    <span>{v.completed_count} / {v.segment_count} sentences</span>
                    {started && remaining > 0 && <span className="text-text-muted">{remaining} left</span>}
                    {v.source_type === 'unavailable' && <span className="text-amber-300">Media unavailable</span>}</p></div>
                <div className="row-progress">
                  <span>{pct}%</span><progress aria-label={v.title + ' progress'} max={100} value={pct}/></div>
                <button className="secondary-button row-action" data-video={v.id} onClick={() => selectVideo(v.id)}><Play size={14}/>{v.source_type === 'unavailable' ? 'Open lesson' : isComplete(v) ? 'Review Practice' : started ? 'Continue Practice' : 'Start Practice'}</button>
                <button
                  type="button"
                  className="quiet-button row-delete hover:text-danger hover:bg-danger/10"
                  aria-label={'Remove ' + v.title + ' from library'}
                  title={'Remove ' + v.title}
                  onClick={() => { setRemoveError(''); setVideoToRemove(v); }}
                >
                  <Trash2 size={16} />
                </button>
              </article>;
            })}
          </div>
          {pageCount > 1 && <nav className="library-pages" aria-label="Library pages">
            <button className="quiet-button" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Previous</button>
            <span>{currentPage*pageSize+1}–{Math.min((currentPage+1)*pageSize,visibleVideos.length)} of {visibleVideos.length}</span>
            <button className="quiet-button" disabled={currentPage+1===pageCount} onClick={()=>setPage(currentPage+1)}>Next</button></nav>}
        </section>
        </>}
      </main>
      <VideoLoaderModal
        key={importVisit}
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        initialJobId={pendingJobId}
        onSuccess={(id) => {
          setIsModalOpen(false);
          setPendingJobId(null);
          selectVideo(id);
        }}
      />
      <ConfirmDialog
        open={Boolean(videoToRemove)}
        title="Remove this video?"
        icon={<Trash2 size={20} />}
        description={
          videoToRemove && (
            <>
              <span className="font-medium text-text-primary">{videoToRemove.title}</span> and its practice history will be permanently removed from your library
              {videoToRemove.source_type === 'local' ? ', including the copy stored by this app' : ''}. This cannot be undone.
            </>
          )
        }
        cancelLabel="Keep video"
        confirmLabel={removeVideo.isPending ? 'Removing…' : 'Remove video'}
        confirmIcon={<Trash2 size={16} />}
        tone="danger"
        pending={removeVideo.isPending}
        error={removeError || null}
        onCancel={() => { setVideoToRemove(null); setRemoveError(''); }}
        onConfirm={() => videoToRemove && removeVideo.mutate(videoToRemove.id)}
      />
    </div>
  );
};
