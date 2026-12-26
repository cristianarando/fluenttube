import { useReading } from '../stores/useReading';
import {useMistakeReview} from '../hooks/useMistakeReview';
import { useDialogFocus } from '../hooks/useDialogFocus';
import React, { useEffect, useRef, useState, useCallback, useContext } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Eye,
  Check,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  FileText,
  Sparkles,
  Headphones,
  PenLine,
  Mic,
  Play,
  BookOpen,
  X,
  Repeat,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useStudyStore, StudyStep } from '../stores/useStudyStore';
import { useSettingsStore } from '../stores/useSettingsStore';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { Tabs } from '../components/ui/Tabs';
import { OriginalWaveform } from '../components/OriginalWaveform';
import { SegmentList } from '../components/SegmentList';
import { TranscriptEditor } from '../components/TranscriptEditor';
import { SavePhrase } from '../components/ReviewActions';
import { VideoPlayer, VideoPlayerRef } from '../components/VideoPlayer';
import { DictationBox } from '../components/DictationBox';
import { ShadowingStudio } from '../components/ShadowingStudio';
import { GrammarTutorDrawer } from '../components/GrammarTutorDrawer';
import { OpenWordAtlas } from '../components/phoneticsNavigation';
import { GrammarButton } from '../grammar/GrammarButton';
import { BritishInspector } from '../components/BritishInspector';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { PlayerAdapter } from '../player/types';
import { TutorExplanationDTO } from '../api/types';
import { requestExplanation } from '../api/explanation';

export interface StudyPageProps {
  videoId: number;
  suspended?: boolean;
  onBackToLibrary: () => void;
  customPlayerAdapter?: PlayerAdapter;
}

export const StudyPage: React.FC<StudyPageProps> = ({
  videoId,
  suspended = false,
  onBackToLibrary,
  customPlayerAdapter,
}) => {
  const queryClient = useQueryClient();
  const openPhoneticsLab = useContext(OpenWordAtlas);
  const {
    video,
    activeSegmentId,
    activePosition,
    showRecordingWarning,
    isSidebarOpen,
    activeStep,
    isRecording,
    isTutorOpen,
    setIsTutorOpen,
    setVideo,
    selectSegment,
    setShowRecordingWarning,
    requestDiscardRecording,
    toggleSidebar,
    setSidebarOpen,
    setActiveStep,
  } = useStudyStore();

  const [selectedWord, setSelectedWord] = useState<string | null>(null);
  const [tutorExplanation, setTutorExplanation] = useState<TutorExplanationDTO | null>(null);
  const [isLoadingTutor, setIsLoadingTutor] = useState<boolean>(false);
  const [tutorError, setTutorError] = useState<string | null>(null);
  const [isInspectorOpen, setIsInspectorOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<'word' | 'grammar'>('word');
  const playbackSpeed = useSettingsStore((s) => s.playbackSpeed);
  const setPlaybackSpeed = useSettingsStore((s) => s.setPlaybackSpeed);
  const autoLoop = useSettingsStore((s) => s.autoLoop);
  const setAutoLoop = useSettingsStore((s) => s.setAutoLoop);


  const playerRef = useRef<VideoPlayerRef>(null);
  const tutorTriggerRef = useRef<HTMLButtonElement>(null);
  const pendingAutoPlayRef = useRef<boolean>(false);
  const pendingNavigationRef = useRef<(() => void) | null>(null);
  const inspectorRef = useRef<HTMLElement>(null);
  const recordingDialog = useRef<HTMLDivElement>(null);
  const autoExpandedSidebarRef = useRef(false);
  useDialogFocus(recordingDialog, showRecordingWarning, () => setShowRecordingWarning(false));

  useEffect(() => {
    if (autoExpandedSidebarRef.current) return;
    autoExpandedSidebarRef.current = true;
    if (
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(min-width: 1024px) and (min-height: 600px)').matches &&
      !useStudyStore.getState().isSidebarOpen
    ) {
      setSidebarOpen(true);
    }
  }, [setSidebarOpen]);

  useEffect(() => {
    if (isInspectorOpen) inspectorRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [isInspectorOpen, selectedWord]);

  useEffect(() => {
    if (!isInspectorOpen || suspended) return;
    const onOutside = (event: PointerEvent) => {
      if (event.target instanceof Element && event.target.closest('[data-word-chip], [data-inspector-trigger]')) return;
      if (event.target instanceof Node && !inspectorRef.current?.contains(event.target)) setIsInspectorOpen(false);
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsInspectorOpen(false);
    };
    document.addEventListener('pointerdown', onOutside, true);
    document.addEventListener('keydown', onEscape);
    return () => {
      document.removeEventListener('pointerdown', onOutside, true);
      document.removeEventListener('keydown', onEscape);
    };
  }, [isInspectorOpen, suspended]);

  const { data: fetchedVideo, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['video', videoId],
    queryFn: () => apiClient.getVideo(videoId),
  });

  // Synchronize store when video data loads
  useEffect(() => {
    if (fetchedVideo) {
      setVideo(fetchedVideo);
    }
  }, [fetchedVideo, setVideo]);

  const currentVideo = video?.id === videoId ? video : null;
  const activeSegment = currentVideo?.segments.find((s) => s.id === activeSegmentId) ?? null;
  const subtitles = useReading(state=>state.reading.subtitles);
  const isRetrying = useStudyStore(s => s.retryingSegmentId) === activeSegmentId;
  const isSegmentUnlocked = activeSegment ? Boolean((activeSegment.completed || activeSegment.revealed) && !isRetrying) : false;
  const totalSegments = currentVideo?.segments.length ?? 0;
  const review = useMistakeReview(videoId, suspended);
  const reviewIndex = activeSegmentId == null ? -1 : review.sentences.indexOf(activeSegmentId);
  const isLastSegment = reviewIndex >= 0 ? reviewIndex === review.sentences.length-1 : activePosition >= totalSegments - 1;
  const isFirstSegment = reviewIndex >= 0 ? reviewIndex === 0 : activePosition <= 0;
  const [speechSegment,setSpeechSegment] = useState<number | null>(null);
  useEffect(() => {
    if (activeStep === 'shadow') setSpeechSegment(activeSegmentId);
    else if (speechSegment !== activeSegmentId) setSpeechSegment(null);
  }, [activeStep,activeSegmentId,speechSegment]);
  const activeTutorSegmentRef = useRef<number | null>(null);

  // Reset selected word and explanation when switching segments (F-12)
  useEffect(() => {
    setSelectedWord(null);
    setTutorExplanation(null);
    setTutorError(null);
    setIsLoadingTutor(false);
    activeTutorSegmentRef.current = activeSegmentId;
  }, [activeSegmentId]);

  // Request tutor explanation for current segment with generation guard (F-12)
  const handleRequestTutor = useCallback(async () => {
    if (!activeSegment) return;
    const reqSegmentId = activeSegment.id;
    activeTutorSegmentRef.current = reqSegmentId;
    setIsLoadingTutor(true);
    setTutorError(null);
    try {
      const res = await requestExplanation(reqSegmentId, activeSegment.text);
      if (activeTutorSegmentRef.current === reqSegmentId) {
        setTutorExplanation(res);
      }
    } catch (err: any) {
      if (activeTutorSegmentRef.current === reqSegmentId) {
        const code = err?.code || '';
        if (code === 'TUTOR_PROVIDER_UNAVAILABLE' || err?.statusCode === 503) {
          setTutorError(err?.message || "Tutor service is unavailable. Check provider config.");
        } else if (code === 'SEGMENT_LOCKED') {
          setTutorError("Sentence must be completed or revealed before requesting tutor analysis.");
        } else {
          setTutorError(err?.message || "Failed to generate tutor explanation.");
        }
      }
    } finally {
      if (activeTutorSegmentRef.current === reqSegmentId) {
        setIsLoadingTutor(false);
      }
    }
  }, [activeSegment]);

  const changeStep = (step: StudyStep) => {
    if (isRecording && step !== activeStep) {
      pendingNavigationRef.current = () => { playerRef.current?.pause(); setActiveStep(step); };
      setShowRecordingWarning(true);
      return;
    }
    playerRef.current?.pause();
    setActiveStep(step);
  };

  // Serialize writes so that a delayed request cannot overwrite the last sentence.
  const pendingProgress = useRef(Promise.resolve());
  const lastProgress = useRef<number | null>(null);
  useEffect(() => {
    if (!activeSegment || activeSegment.id === lastProgress.current || suspended) return;
    const id = activeSegment.id;
    lastProgress.current = id;
    pendingProgress.current = pendingProgress.current.then(async () => {
      await apiClient.updateVideoProgress(videoId, id);
    }).catch(() => { if (lastProgress.current === id) lastProgress.current = null; });
  }, [activeSegment?.id, videoId, suspended]);
  const handleSelectSegment = useCallback((id: number) => {
    if (isRecording) pendingNavigationRef.current = () => { selectSegment(id); };
    selectSegment(id);
  }, [isRecording, selectSegment]);

  const handleNextSegment = (autoPlay = false) => {
    if (isLastSegment || !video) return;
    if (reviewIndex >= 0) { void review.open(review.sentences[reviewIndex + 1]); return; }
    const nextSeg = video.segments[activePosition + 1];
    if (nextSeg) {
      if (autoPlay && typeof document !== 'undefined' && !document.hidden && !isRecording) {
        pendingAutoPlayRef.current = true;
      }
      handleSelectSegment(nextSeg.id);
    }
  };

  // Continuous dictation: automatically play next sentence once segment bounds commit (F-02)
  useEffect(() => {
    if (suspended) {
      pendingAutoPlayRef.current = false;
      return;
    }
    if (pendingAutoPlayRef.current && activeSegment && !isRecording) {
      pendingAutoPlayRef.current = false;
      if (typeof document !== 'undefined' && document.hidden) return;
      const t = window.setTimeout(() => {
        playerRef.current?.play();
      }, 70);
      return () => window.clearTimeout(t);
    }
  }, [activeSegmentId, activeSegment, isRecording, suspended]);

  const handlePrevSegment = () => {
    if (isFirstSegment || !video) return;
    if (reviewIndex >= 0) { void review.open(review.sentences[reviewIndex - 1]); return; }
    const prevSeg = video.segments[activePosition - 1];
    if (prevSeg) {
      handleSelectSegment(prevSeg.id);
    }
  };

  const handleBackToLibrary = () => {
    const returnToLibrary = () => {
      void pendingProgress.current.then(() => queryClient.invalidateQueries({ queryKey: ['videos'] }));
      onBackToLibrary();
    };
    if (isRecording) {
      pendingNavigationRef.current = returnToLibrary;
      setShowRecordingWarning(true);
      return;
    }
    returnToLibrary();
  };

  // Keyboard shortcuts map
  useKeyboardShortcuts({
    enabled: !suspended && !isTutorOpen && !showRecordingWarning && !review.busy,
    onReplay: () => playerRef.current?.replay(),
    onPrevSegment: handlePrevSegment,
    onNextSegment: () => handleNextSegment(false),
    isRecording,
    onClose: () => {
      if (showRecordingWarning) setShowRecordingWarning(false);
    },
  });

  const completionPct =
    currentVideo && currentVideo.segment_count > 0
      ? Math.round((currentVideo.completed_count / currentVideo.segment_count) * 100)
      : 0;

  return (
    <div className="study-shell min-h-screen bg-background text-text-primary flex flex-col overflow-x-hidden" data-activity={activeStep}>
      {/* Recording Warning Modal */}
      {showRecordingWarning && (
        <div
          ref={recordingDialog}
          role="dialog"
          aria-modal="true"
          aria-labelledby="recording-warning-title"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-surface border border-danger/60 rounded-panel p-6 shadow-2xl space-y-4">
            <div className="flex items-center space-x-3 text-danger">
              <AlertTriangle className="w-6 h-6 shrink-0" />
              <h3 id="recording-warning-title" className="text-base font-bold text-white">
                Audio Recording in Progress
              </h3>
            </div>
            <p className="text-xs text-text-secondary leading-relaxed">
              Navigating to another sentence right now will discard your active audio capture.
              Please stop the recording before switching segments.
            </p>
            <div className="flex items-center justify-end space-x-3 pt-2">
              <button
                type="button"
                onClick={() => { pendingNavigationRef.current = null; setShowRecordingWarning(false); }}
                className="px-4 py-2 rounded-control text-xs font-semibold text-text-secondary hover:text-white bg-surface-raised hover:bg-surface-raised/80 border border-border transition"
              >
                Keep Recording
              </button>
              <button
                type="button"
                onClick={() => {
                  requestDiscardRecording();
                  setShowRecordingWarning(false);
                  pendingNavigationRef.current?.();
                  pendingNavigationRef.current = null;
                }}
                className="px-4 py-2 rounded-control text-xs font-semibold text-white bg-danger hover:bg-danger/90 transition shadow-lg shadow-danger/25"
              >
                Stop Recording & Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Top Header */}
      <header className="border-b border-border bg-surface sticky top-0 z-30 w-full">
        <div className="study-header mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          {/* Left: Navigation and Truncated Title */}
          <div className="flex items-center space-x-3 min-w-0">
            <button
              type="button"
              onClick={handleBackToLibrary}
              aria-label="Back to Library"
              className="flex items-center space-x-1.5 px-3 py-1.5 rounded-control text-xs font-semibold text-text-secondary hover:text-white bg-surface-raised border border-border/80 hover:border-border transition shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Library</span>
            </button>

            <div className="h-4 w-px bg-border shrink-0" />

            <h1
              className="text-sm font-semibold text-white truncate max-w-[200px] sm:max-w-xs md:max-w-md lg:max-w-lg cursor-default"
              title={currentVideo ? currentVideo.title : 'Loading video...'}
            >
              {currentVideo ? currentVideo.title : 'Loading video...'}
            </h1>
          </div>

          {/* Right: Global nav + Progress bar */}
          <div className="flex items-center space-x-2 sm:space-x-3 shrink-0">
            <div className="hidden md:flex items-center gap-1">
              {openPhoneticsLab && (
                <button
                  type="button"
                  className="quiet-button px-2.5 py-1.5 text-xs whitespace-nowrap"
                  disabled={isRecording || review.busy}
                  onClick={() => openPhoneticsLab()}
                >
                  Phonetics Lab
                </button>
              )}
              <span className="[&>button]:px-2.5 [&>button]:py-1.5 [&>button]:text-xs [&>button]:whitespace-nowrap">
                <GrammarButton disabled={isRecording || review.busy} />
              </span>
            </div>
            {currentVideo && (
              <div className="hidden sm:flex flex-col items-end space-y-1 pl-2 border-l border-border/60">
                <div className="flex items-center space-x-2 text-[11px] font-mono text-text-secondary">
                  <span>
                    {currentVideo.completed_count}/{currentVideo.segment_count} completed
                  </span>
                  <span className="font-semibold text-accent">{completionPct}%</span>
                </div>
                <div className="w-24 sm:w-28 h-1.5 bg-background rounded-full overflow-hidden border border-border/50">
                  <div
                    className="h-full bg-accent rounded-full transition-all duration-300"
                    style={{ width: `${completionPct}%` }}
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Workspace Body: Unified 3-Column Layout */}
      <main id="main-content" className="study-main flex-1 w-full mx-auto p-3 sm:p-5">
        {isLoading && (
          <div className="flex flex-col items-center justify-center py-24 space-y-3">
            <div className="w-8 h-8 border-3 border-accent/20 border-t-accent rounded-full animate-spin" />
            <p className="text-xs text-text-secondary font-mono">Loading workspace...</p>
          </div>
        )}

        {isError && (
          <div className="p-6 rounded-panel bg-danger/10 border border-danger/40 text-center max-w-md mx-auto my-12 space-y-3">
            <AlertTriangle className="w-8 h-8 text-danger mx-auto" />
            <h3 className="text-sm font-semibold text-white">Error loading video</h3>
            <p className="text-xs text-danger">
              {error instanceof Error ? error.message : 'Video could not be loaded.'}
            </p>
            <button type="button" className="secondary-button mx-auto" onClick={() => void refetch()}>Retry video</button>
            <button
              type="button"
              onClick={onBackToLibrary}
              className="px-4 py-2 bg-surface-raised text-xs font-semibold text-text-primary rounded-control hover:bg-surface border border-border transition"
            >
              Return to Library
            </button>
          </div>
        )}

        {currentVideo && video && !isError && (
          <div className="study-grid w-full grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* The player stays first in the keyboard and mobile reading order. */}
            <section
              aria-label="Video player"
              className="study-media lg:col-span-5 flex flex-col space-y-4 min-w-0"
            >
              {/* Local Video Player */}
              <VideoPlayer
                ref={playerRef}
                videoId={video.source_key}
                mediaUrl={video.source_type === 'local' ? apiClient.getVideoMediaUrl(video.id) : undefined}
                title={video.title}
                startSeconds={activeSegment?.start_seconds ?? 0}
                endSeconds={activeSegment?.end_seconds ?? undefined}
                nextStartSeconds={video.segments[activePosition + 1]?.start_seconds ?? undefined}
                customAdapter={customPlayerAdapter}
              />
              {subtitles && activeSegment && isSegmentUnlocked &&
                <p className="clip-subtitle" aria-live="polite">{activeSegment.text}</p>}
            </section>

            {/* COLUMN 2: CENTER (Active Dictation & Unified Shadowing Studio) */}
            <section
              aria-label="Dictation and Shadowing Workspace"
              className="study-work lg:col-span-7 flex flex-col space-y-4 min-w-0"
            >
              {/* Stepper & Navigation Card */}
              <div className="study-navigation bg-surface rounded-panel border border-border p-2.5 sm:p-4 shadow-lg space-y-2 sm:space-y-3">
                <div className="flex items-center justify-between border-b border-border/80 pb-2 sm:pb-3 flex-wrap gap-2 sm:gap-3">
                  <Tabs<StudyStep>
                    label="Practice activity"
                    value={activeStep}
                    onChange={changeStep}
                    className="flex items-center gap-1 w-full bg-background p-1 rounded-2xl"
                    tabClassName="study-step"
                    options={(['listen', 'dictate', 'shadow'] as StudyStep[]).map((step, index) => {
                      const Icon = step === 'listen' ? Headphones : step === 'dictate' ? PenLine : Mic;
                      return {
                        value: step,
                        id: `step-${step}`,
                        controls: 'practice-panel',
                        icon: <Icon size={16} />,
                        label: `${index + 1}. ${step === 'listen' ? 'Listen' : step === 'dictate' ? 'Write' : 'Speak'}`,
                      };
                    })}
                  />

                  {/* Sentence Indicator */}
                  <div className="flex items-center space-x-2 text-xs text-text-secondary">
                    <span className="font-mono text-white font-semibold">
                      Sentence {activePosition + 1} of {totalSegments}
                    </span>
                    <div className="flex items-center space-x-1 pl-1">
                      <button
                        type="button"
                        onClick={handlePrevSegment}
                        disabled={isFirstSegment}
                        title={isFirstSegment ? 'Already on first sentence' : 'Previous sentence (Alt+Left)'}
                        aria-label="Previous sentence"
                        className="p-1 rounded bg-surface-raised border border-border text-text-secondary hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleNextSegment(false)}
                        disabled={isLastSegment}
                        title={isLastSegment ? 'Already on last sentence' : 'Next sentence (Alt+Right)'}
                        aria-label="Next sentence"
                        className="p-1 rounded bg-surface-raised border border-border text-text-secondary hover:text-white disabled:opacity-30 disabled:cursor-not-allowed transition"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* Sentence Info / Status */}
                <div className="flex items-center justify-between text-xs text-text-secondary bg-surface-raised/70 p-3 rounded-control border border-border/60 flex-wrap gap-2">
                  <div className="flex items-center space-x-3">
                    <span className="font-mono text-slate-400">
                      {activeSegment ? `${Math.max(1, Math.round(activeSegment.end_seconds - activeSegment.start_seconds))} seconds of practice` : 'Choose a sentence'}
                    </span>
                    <span className="flex items-center space-x-1.5">
                      {activeSegment?.completed ? (
                        <span className="text-emerald-400 font-semibold flex items-center space-x-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>Completed</span>
                        </span>
                      ) : activeSegment?.revealed ? (
                        <span className="text-amber-400 font-semibold flex items-center space-x-1">
                          <Eye className="w-3.5 h-3.5" />
                          <span>Revealed</span>
                        </span>
                      ) : (
                        <span className="text-text-secondary flex items-center space-x-1">
                          <span>Dictation in progress</span>
                        </span>
                      )}
                    </span>
                  </div>

                  {/* Explain sentence button */}
                  <button
                    ref={tutorTriggerRef}
                    type="button"
                    data-inspector-trigger="true"
                    disabled={!isSegmentUnlocked}
                    onClick={() => {
                      const wideDesktop =
                        typeof window !== 'undefined' &&
                        typeof window.matchMedia === 'function' &&
                        window.matchMedia('(min-width: 1280px)').matches;
                      if (wideDesktop) {
                        setInspectorTab('grammar');
                        setIsInspectorOpen(true);
                        if (!tutorExplanation && !isLoadingTutor) {
                          void handleRequestTutor();
                        }
                      } else {
                        setIsTutorOpen(true);
                      }
                    }}
                    aria-label="Explain sentence with AI tutor"
                    title={
                      isSegmentUnlocked
                        ? 'Explain sentence grammar and vocabulary with AI tutor'
                        : 'Complete or reveal sentence to unlock tutor explanation'
                    }
                    className={`flex items-center space-x-1.5 px-2.5 py-1 rounded-control text-xs font-semibold transition ${
                      isSegmentUnlocked
                        ? 'bg-accent/15 text-accent border border-accent/40 hover:bg-accent/25 active:scale-95 shadow-xs'
                        : 'bg-surface text-text-secondary border border-border/70 opacity-40 cursor-not-allowed'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Explain this sentence</span>
                  </button>
                </div>
              </div>

              <div id="practice-panel" role="tabpanel" aria-labelledby={`step-${activeStep}`} className="space-y-4">
              {activeStep === 'listen' && activeSegment && <div className="listen-panel space-y-4">
                <div className="space-y-1.5">
                  <h2><Headphones size={20}/> Listening</h2>
                </div>
                {video.source_type === 'local' && (
                  <OriginalWaveform
                    segmentId={activeSegment.id}
                    paused={false}
                    disabled={false}
                    onPlay={() => playerRef.current?.pause()}
                    onFallback={() => playerRef.current?.replay()}
                  />
                )}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-border/60">
                  <div className="flex flex-wrap items-center gap-2">
                    <ChoiceGroup
                      size="sm"
                      label="Listening speed"
                      value={String([0.75, 1, 1.25].reduce((prev, curr) => (Math.abs(curr - playbackSpeed) < Math.abs(prev - playbackSpeed) ? curr : prev)))}
                      options={[
                        { value: '0.75', label: '0.75x' },
                        { value: '1', label: '1x' },
                        { value: '1.25', label: '1.25x' },
                      ]}
                      onChange={(value) => setPlaybackSpeed(Number(value))}
                    />
                    <button
                      type="button"
                      aria-pressed={autoLoop}
                      onClick={() => setAutoLoop(!autoLoop)}
                      className={`clip-repeat px-2.5 text-xs border rounded-control transition ${
                        autoLoop
                          ? 'bg-accent/15 border-accent text-accent font-semibold'
                          : 'bg-background border-border text-text-secondary hover:text-white'
                      }`}
                    >
                      <Repeat size={13} />
                      <span>Loop</span>
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button type="button" className="secondary-button" onClick={() => playerRef.current?.replay()}><Play size={16}/>Listen to this sentence</button>
                    <button type="button" className="primary-button" onClick={() => changeStep('dictate')}>Open dictation<ChevronRight size={16}/></button>
                  </div>
                </div>
              </div>}
              {/* Keep drafts and sessions intact while switching activities. */}
              <div hidden={activeStep !== 'dictate'}>
              {activeSegment ? (
                <DictationBox
                  key={activeSegment.id + activeSegment.text}
                  onReplay={() => playerRef.current?.replay()}
                  isActive={!suspended && activeStep === 'dictate' && !isTutorOpen && !showRecordingWarning}
                  segment={activeSegment}
                  onNext={handleNextSegment}
                  isLastSegment={isLastSegment}
                  onSelectWord={(word) => { setSelectedWord(word); setInspectorTab('word'); setIsInspectorOpen(true); }}
                  onToggleShadowing={() => changeStep('shadow')}
                  isShadowingRecording={isRecording}
                />
              ) : (
                <div className="bg-surface rounded-panel border border-border p-8 text-center text-text-secondary">
                  Select a sentence to begin dictation.
                </div>
              )}
              </div>

              <div hidden={activeStep !== 'shadow'} className="space-y-4">
              {(activeStep === 'shadow' || (activeSegmentId != null && speechSegment === activeSegmentId)) && <ShadowingStudio
                key={activeSegment?.text}
                segment={activeSegment}
                onListenOriginal={() => playerRef.current?.replay()}
                onBeforeRecord={() => playerRef.current?.pause()}
              />}
              </div>
              </div>

              <div className="study-tools flex flex-wrap items-center justify-end gap-1.5 sm:gap-2 text-xs text-text-secondary border-t border-border/60 pt-2">
                {review.message && <p role="status">{review.message}</p>}
                {reviewIndex >= 0 ? <><span>Review {reviewIndex+1} of {review.sentences.length}</span><button className="quiet-button" onClick={()=>review.reset('Review finished.')}>Finish review</button></> :
                  <button className="quiet-button" disabled={isRecording || review.busy} onClick={()=>void review.open()}>Practise my mistakes</button>}
                {activeSegment && <SavePhrase key={activeSegment.id + activeSegment.text} segmentId={activeSegment.id}/>}
                {activeSegment && <TranscriptEditor key={activeSegment.id} segment={activeSegment} disabled={isRecording || review.busy} onSave={updated=>{
                  const state = useStudyStore.getState();
                  const draft = state.drafts[activeSegment.id];
                  state.forgetVideo(-1, [activeSegment.id]);
                  if (draft) state.setDraft(activeSegment.id, draft);
                  state.setRetryingSegmentId(null);
                  setVideo(updated); setActiveStep('dictate');
                  void queryClient.invalidateQueries({queryKey:['reviews']});
                  queryClient.setQueryData(['video',videoId],updated); void queryClient.invalidateQueries({queryKey:['videos']});
                  activeTutorSegmentRef.current = null; setTutorExplanation(null); setIsInspectorOpen(false); review.reset(); setSpeechSegment(null);
                }}/>}
                <span className="md:hidden flex items-center gap-1">
                  <button className="quiet-button" disabled={isRecording || review.busy || !openPhoneticsLab} onClick={() => openPhoneticsLab?.()}>Phonetics Lab</button>
                  <GrammarButton disabled={isRecording || review.busy}/>
                </span>
                <button data-inspector-trigger="true" className="quiet-button" aria-expanded={isInspectorOpen} onClick={() => setIsInspectorOpen(!isInspectorOpen)}><BookOpen size={16}/>Vocabulary &amp; study notes</button>
              </div>
              {video.completed_count === video.segment_count && video.segment_count > 0 && <div role="status" className="study-complete"><h2 className="font-semibold text-accent">You’ve practised every sentence. Nicely done.</h2><button className="secondary-button" onClick={handleBackToLibrary}>Back to your library<ChevronRight size={16} /></button></div>}
            </section>

            {/* Segment List Panel: Anti-Spoiler Transcript with Masked Dots */}
            <div data-expanded={isSidebarOpen} className="study-sentences bg-surface rounded-panel border border-border p-4 shadow-lg flex flex-col space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <FileText className="w-4 h-4 text-accent" />
                  <h2 className="text-xs font-bold uppercase tracking-wider text-text-primary">
                    Practice Sentences ({video.segments.length})
                  </h2>
                </div>

                <button
                  type="button"
                  onClick={toggleSidebar}
                  aria-expanded={isSidebarOpen}
                  aria-label={isSidebarOpen ? 'Collapse sentence list' : 'Expand sentence list'}
                  className="flex items-center space-x-1 px-2.5 py-2 rounded-control bg-surface-raised border border-border text-xs text-text-secondary hover:text-white transition"
                >
                  <span>{isSidebarOpen ? 'Hide' : 'Show'}</span>
                  {isSidebarOpen ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>

              <div className={isSidebarOpen ? 'block' : 'hidden'}>
                <SegmentList
                  segments={video.segments}
                  activeSegmentId={activeSegmentId}
                  onSelectSegment={handleSelectSegment}
                />
              </div>
            </div>

            {/* COLUMN 3: RIGHT (Fixed British Study Inspector) */}
            {isInspectorOpen && <section
              ref={inspectorRef}
              aria-label="British Study Inspector"
              className="study-inspector bg-surface rounded-panel border border-border overflow-hidden flex flex-col scroll-mt-20"
            >
              <div className="flex items-center justify-between px-5 pt-4"><h2 className="text-sm font-semibold">Your study notes</h2><button className="quiet-button" aria-label="Close study notes" onClick={() => setIsInspectorOpen(false)}><X size={18} /></button></div>
              <BritishInspector
                selectedWord={selectedWord}
                onClearSelectedWord={() => setSelectedWord(null)}
                segment={activeSegment}
                tutorExplanation={tutorExplanation}
                isLoadingTutor={isLoadingTutor}
                tutorError={tutorError}
                onRequestTutor={handleRequestTutor}
                activeTab={inspectorTab}
                onTabChange={setInspectorTab}
              />
            </section>}
          </div>
        )}
      </main>

      {/* Grammar Tutor Slide-out Drawer */}
      <GrammarTutorDrawer
        isOpen={isTutorOpen}
        onClose={() => setIsTutorOpen(false)}
        segment={activeSegment}
        triggerRef={tutorTriggerRef}
      />
    </div>
  );
};
