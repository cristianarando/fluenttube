import { useDictationSession } from '../hooks/useDictationSession';
import {useDictationHints} from './dictation/useDictationHints';
import {DictationShortcuts} from './dictation/DictationShortcuts';
import {DictationWords} from './dictation/DictationWords';
import {practiceTokens, matchDraftPrefix} from './dictation/wordFeedback';
import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
  Check,
  Eye,
  RotateCcw,
  ArrowRight,
  AlertCircle,
  Lightbulb,
  Keyboard,
  Trash2,
  Mic,
  BookOpen,
} from 'lucide-react';
import { Switch } from './ui/Switch';
import { DismissMistake, ExpressionPicker, SavePhrase } from './ReviewActions';
import { SentenceIpa } from './SentenceIpa';
import { useQueryClient } from '@tanstack/react-query';
import { SegmentDTO } from '../api/types';
import { apiClient } from '../api/client';
import { useStudyStore } from '../stores/useStudyStore';
import { useKeyboardShortcuts } from '../hooks/useKeyboardShortcuts';
import { useSettingsStore } from '../stores/useSettingsStore';

export interface DictationBoxProps {
  isActive?: boolean;
  segment: SegmentDTO;
  onReplay?: () => void;
  onNext?: (autoPlay?: boolean) => void;
  isLastSegment?: boolean;
  onSelectWord?: (word: string) => void;
  onToggleShadowing?: () => void;
  isShadowingRecording?: boolean;
}

export const DictationBox: React.FC<DictationBoxProps> = ({
  isActive = true,
  segment,
  onReplay,
  onNext,
  isLastSegment = false,
  onSelectWord,
  onToggleShadowing,
  isShadowingRecording = false,
}) => {
  const queryClient = useQueryClient();
  const autoAdvance = useSettingsStore(s => s.autoAdvance);
  const setAutoAdvance = useSettingsStore(s => s.setAutoAdvance);
  const {
    drafts,
    setDraft,
    setSession,
    results,
    setResult,
    staleDiffs,
    setStaleDiff,
    updateSegment,
    retryingSegmentId,
    setRetryingSegmentId,
  } = useStudyStore();

  const { session, ensureSession, loading: isLoadingSession, setLoading: setIsLoadingSession } = useDictationSession(segment.id, isActive);
  const [isChecking, setIsChecking] = useState(false);
  const [isRevealing, setIsRevealing] = useState(false);
  const [checkError, setCheckError] = useState<string | null>(null);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [selectedText, setSelectedText] = useState<string>('');
  const [showIpa, setShowIpa] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const lastTabTimeRef = useRef<number>(0);
  // Only submit an exact answer following a learner edit, never when restoring a draft.
  const autoSubmittedRef = useRef<boolean>(true);
  const currentSubmissionIdRef = useRef<string | null>(null);
  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeSegmentIdRef = useRef<number>(segment.id);
  activeSegmentIdRef.current = segment.id;
  const isActiveRef = useRef(isActive);
  isActiveRef.current = isActive;

  const mounted = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const draft = drafts[segment.id] ?? '';
  const result = results[segment.id] ?? null;
  const isStale = staleDiffs[segment.id] ?? false;

  // Clear pending advance timer and draft selection when switching segments or unmounting
  useEffect(() => {
    setSelectedText('');
    return () => {
      if (advanceTimerRef.current) {
        clearTimeout(advanceTimerRef.current);
        advanceTimerRef.current = null;
      }
    };
  }, [segment.id, isActive, autoAdvance]);

  // Reset auto-submit tracker and submission ID on segment change
  useEffect(() => {
    autoSubmittedRef.current = true;
    currentSubmissionIdRef.current = null;
    setShowIpa(false);
  }, [segment.id]);

  const targetNorm = useMemo(() => practiceTokens(segment.text), [segment.text]);
  const draftNorm = useMemo(() => practiceTokens(draft), [draft]);
  const wordFeedback = useMemo(() => matchDraftPrefix(draft, draftNorm, targetNorm), [draft, draftNorm, targetNorm]);
  const matchedDisplayTokens = wordFeedback.matched;

  const isRetrying = retryingSegmentId === segment.id;
  const isCompleted = segment.completed || (result?.completed ?? false);
  const isRevealed = session?.answer_revealed ?? false;

  const isAnswerVisible =
    isRevealed ||
    (result?.is_exact ?? false) ||
    (!isRetrying && (segment.completed || segment.revealed));

  const focusFilledWord = useCallback(() => {
    autoSubmittedRef.current = false;
    textareaRef.current?.focus();
  }, []);
  const {requestHint, busy: isHinting, message: hintMessage, clearMessage: clearHint} = useDictationHints({
    segmentId: segment.id, tokens: targetNorm.display_tokens, matched: matchedDisplayTokens,
    ensureSession, disabled: !isActive || isAnswerVisible, onFill: focusFilledWord,
  });

  const handleCheck = useCallback(async () => {
    if (!draft.trim() || isChecking) return;

    textareaRef.current?.focus();
    setIsChecking(true);
    setCheckError(null);
    clearHint();

    try {
      const activeSession = session || await ensureSession(segment.id);
      if (!currentSubmissionIdRef.current) {
        currentSubmissionIdRef.current =
          typeof crypto !== 'undefined' && crypto.randomUUID
            ? crypto.randomUUID()
            : `check_${Date.now()}`;
      }

      const checkRes = await apiClient.checkDictation(activeSession.id, {
        input_text: draft,
        client_request_id: currentSubmissionIdRef.current,
      });

      void queryClient.invalidateQueries({queryKey: ['reviews']});
      // Repeated checks of the same answer use the same ID until the learner edits the draft.
      if (!mounted.current || activeSegmentIdRef.current !== segment.id || (useStudyStore.getState().drafts[segment.id] ?? '') !== draft) return;
      setResult(segment.id, checkRes);

      if (checkRes.is_exact) {
        setRetryingSegmentId(null);
        if (!activeSession.answer_revealed) {
          updateSegment(segment.id, {
            completed: true,
            shadowing_unlocked: true,
          });
        }
        // Continuous dictation (F-02): automatically advance and play next segment after brief UX feedback (approx 600ms)
        if (autoAdvance && isActiveRef.current && activeSegmentIdRef.current === segment.id && onNext && !isLastSegment && !isShadowingRecording) {
          if (advanceTimerRef.current) {
            clearTimeout(advanceTimerRef.current);
          }
          advanceTimerRef.current = setTimeout(() => {
            onNext(true);
          }, 600);
        }
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to evaluate dictation';
      setCheckError(message);
    } finally {
      setIsChecking(false);
    }
  }, [draft, isChecking, session, segment.id, ensureSession, setResult, updateSegment, setRetryingSegmentId, onNext, isLastSegment, isShadowingRecording, autoAdvance, isActive]);

  // Submit once after the final word is committed.
  useEffect(() => {
    const allMatched =
      targetNorm.display_tokens.length > 0 &&
      matchedDisplayTokens.size === targetNorm.display_tokens.length &&
      draftNorm.canonical_tokens.length === targetNorm.canonical_tokens.length;

    if (isActive && allMatched && !isChecking && !autoSubmittedRef.current && !isAnswerVisible) {
      autoSubmittedRef.current = true;
      handleCheck();
    }
  }, [matchedDisplayTokens.size, targetNorm, draftNorm, isActive, isChecking, isAnswerVisible, handleCheck]);

  // Reveal answer
  const handleReveal = useCallback(async () => {
    if (isRevealing || isAnswerVisible) return;

    setIsRevealing(true);
    setCheckError(null);

    try {
      const activeSession = session || await ensureSession(segment.id);
      const revRes = await apiClient.revealAnswer(activeSession.id);
      setRetryingSegmentId(null);
      setSession(segment.id, {
        ...activeSession,
        answer_revealed: true,
      });
      updateSegment(segment.id, {
        revealed: true,
        shadowing_unlocked: revRes.shadowing_unlocked,
      });
    } catch (err: unknown) {
      setCheckError(err instanceof Error ? err.message : 'Could not reveal the answer. Try again.');
    } finally {
      setIsRevealing(false);
    }
  }, [session, ensureSession, isRevealing, isAnswerVisible, segment.id, setSession, updateSegment, setRetryingSegmentId]);

  // Try again action (conceals answers across all surfaces for fresh practice)
  const handleTryAgain = useCallback(async () => {
    if (advanceTimerRef.current) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
    setIsLoadingSession(true);
    setCheckError(null);
    clearHint();
    try {
      const newSess = await apiClient.createSession(segment.id);
      if (!mounted.current || activeSegmentIdRef.current !== segment.id) return;
      const state = useStudyStore.getState();
      const changed = state.drafts[segment.id] !== draft || state.staleDiffs[segment.id];
      if (!changed) setDraft(segment.id, '');
      autoSubmittedRef.current = true;
      currentSubmissionIdRef.current = null;
      setRetryingSegmentId(segment.id);
      setSession(segment.id, newSess);
      setResult(segment.id, null);
      if (changed) state.setStaleDiff(segment.id, true);
      textareaRef.current?.focus();
    } catch (err: unknown) {
      setCheckError(err instanceof Error ? err.message : 'Could not start another attempt.');
    } finally {
      setIsLoadingSession(false);
    }
  }, [segment.id, draft, setDraft, setSession, setResult, setRetryingSegmentId]);

  // Keyboard shortcuts integration
  useKeyboardShortcuts({
    enabled: isActive,
    onHint: () => { void requestHint('letter'); },
    onClose: () => setShowHelpModal(false),
  });

  // The first Tab retains normal navigation; catch the second even after focus moves.
  useEffect(() => {
    const onTab = (event: KeyboardEvent) => {
      if (document.querySelector('dialog[open], [aria-modal="true"]') || !isActive || event.key !== 'Tab' || event.shiftKey || event.repeat) {
        lastTabTimeRef.current = 0;
        return;
      }
      const now = Date.now();
      if (lastTabTimeRef.current && now - lastTabTimeRef.current < 350) {
        event.preventDefault();
        lastTabTimeRef.current = 0;
        textareaRef.current?.focus();
        void requestHint('word');
      } else {
        lastTabTimeRef.current = document.activeElement === textareaRef.current ? now : 0;
      }
    };
    document.addEventListener('keydown', onTab, true);
    return () => document.removeEventListener('keydown', onTab, true);
  }, [isActive, requestHint]);

  // Keep the active input and its actions together as the software keyboard opens.
  useEffect(() => {
    const field=textareaRef.current;
    if (!field || !isActive) return;
    const viewport=window.visualViewport;
    function position() {
      if (window.innerWidth<=760 && field && document.activeElement===field) {
        field.scrollIntoView?.({block:'center',inline:'nearest'});
      }
    }
    field.addEventListener('focus',position);
    viewport?.addEventListener('resize',position);
    return ()=>{
      field.removeEventListener('focus',position);
      viewport?.removeEventListener('resize',position);
    };
  },[isActive]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter') {
      if (e.nativeEvent.isComposing) return;
      if (e.shiftKey) return; // Shift+Enter allows newline
      e.preventDefault();
      handleCheck();
    }
  };

  return (
    <div className="dictation-box bg-surface rounded-panel border border-border">
      <div className="flex items-center justify-between border-b border-border/80 pb-3">
        <div className="flex items-center space-x-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-text-primary">
            Dictation Practice
          </h2>
          {isCompleted && (
            <span className="text-[11px] font-semibold text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
              ✓ Completed
            </span>
          )}
          {isRevealed && !isCompleted && (
            <span className="text-[11px] font-semibold text-amber-400 bg-amber-500/10 border border-amber-500/30 px-2 py-0.5 rounded-full">
              Answer Revealed
            </span>
          )}
        </div>

        <div className="flex items-center space-x-2">
          <Switch
            size="sm"
            checked={autoAdvance}
            onChange={setAutoAdvance}
            label="Auto-advance"
            ariaLabel="Automatically play the next sentence after a correct answer"
          />
          {hintMessage && (
            <span role="status" className="text-[11px] font-mono text-amber-300 bg-amber-500/10 border border-amber-500/20 px-2 py-0.5 rounded animate-pulse">
              {hintMessage}
            </span>
          )}

          <button
            type="button"
            onClick={() => setShowHelpModal(true)}
            title="View keyboard shortcuts"
            aria-label="View keyboard shortcuts"
            className="flex items-center space-x-1 text-xs text-text-secondary hover:text-accent transition p-1"
          >
            <Keyboard className="w-4 h-4" />
            <span className="hidden sm:inline text-[11px]">Shortcuts</span>
          </button>
        </div>
      </div>

      <DictationWords tokens={targetNorm.display_tokens} matchedDisplayTokens={wordFeedback.matched} wrong={wordFeedback.wrong}
        isAnswerVisible={isAnswerVisible} isCompleted={isCompleted} session={session} onSelectWord={onSelectWord}/>
      {isAnswerVisible && <>
        <ExpressionPicker key={segment.id+segment.text} segmentId={segment.id} text={segment.text}/>
        <button type="button" className="quiet-button text-xs" aria-expanded={showIpa}
          onClick={() => setShowIpa(value => !value)}>{showIpa ? 'Hide British IPA' : 'Show British IPA'}</button>
        {showIpa && <SentenceIpa segmentId={segment.id} text={segment.text}/>}
      </>}

      {!isAnswerVisible && draft.trim() && <p role="status" className="text-sm text-text-secondary">
        {wordFeedback.wrong !== undefined ? `Check word ${wordFeedback.wrong + 1}. Keep the sentence order.` : wordFeedback.extra ? 'There are extra words at the end.' : `${matchedDisplayTokens.size} / ${targetNorm.display_tokens.length} words correct in order`}
      </p>}
      {/* Evaluation Feedback Panel */}
      {result && !isStale && (
        <div aria-live="polite" className="p-3.5 rounded-control bg-surface-raised border border-border text-xs space-y-2 animate-in fade-in duration-150">
          <div className="flex items-center justify-between font-semibold">
            <span className={result.is_exact ? 'text-emerald-400' : 'text-amber-400'}>
              {result.is_exact ? 'Dictation completed!' : 'Needs practice'}
            </span>
            <span className="font-mono text-slate-300">Score: {result.score}%</span>
          </div>

          <p className="text-text-secondary">Each missing, extra or changed word reduces the score by one part of the normalised transcript length, down to zero.{result.assisted && ' You used a hint or revealed the answer.'}</p>
          {!result.is_exact && <>
            <div className="flex items-center space-x-4 text-[11px] text-text-secondary">
              <span>Words to revisit: {result.alignment.filter(a => a.op === 'substitution').length}</span>
              <span>Missing words: {result.alignment.filter(a => a.op === 'omission').length}</span>
            </div>
            <p>Another wording may be valid. Listen again and use Correct transcript if the reference is wrong.</p>
            <DismissMistake key={result.attempt_id} attemptId={result.attempt_id}/>
          </>}
        </div>
      )}

      {/* Single Accessible Textarea */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-xs text-text-secondary">
          <label htmlFor="dictation-input" className="font-semibold text-white">
            Type what you hear:
          </label>
          {draft.length > 1500 && (
            <span className="font-mono text-[11px] text-amber-300">
              {draft.length} / 2000 chars
            </span>
          )}
        </div>

        <textarea
          ref={textareaRef}
          id="dictation-input"
          aria-label="Type what you hear"
          value={draft}
          onChange={(e) => {
            if (advanceTimerRef.current) {
              clearTimeout(advanceTimerRef.current);
              advanceTimerRef.current = null;
            }
            autoSubmittedRef.current = false;
            currentSubmissionIdRef.current = null;
            setDraft(segment.id, e.target.value);
            setStaleDiff(segment.id, true);
          }}
          onSelect={(e) => {
            const start = e.currentTarget.selectionStart;
            const end = e.currentTarget.selectionEnd;
            if (end > start) {
              const sel = draft.slice(start, end).trim();
              if (sel.length >= 2 && sel.length <= 80) {
                setSelectedText(sel);
                return;
              }
            }
            setSelectedText('');
          }}
          onKeyDown={handleKeyDown}
          placeholder="Type the sentence you hear…"
          aria-describedby="dictation-input-help"
          maxLength={2000}
          rows={3}
          className="w-full bg-background border border-border focus:border-accent rounded-control p-4 text-base text-text-primary placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-accent/20 transition resize-y font-sans leading-relaxed disabled:opacity-50"
        />
        <p id="dictation-input-help" className="max-sm:sr-only text-xs text-text-secondary">Enter to check · Shift+Enter for a new line · Alt+R to listen again</p>
        {selectedText && (
          <div className="flex flex-wrap items-center justify-between px-3 py-1.5 rounded-md bg-accent/10 border border-accent/30 text-xs text-text-primary animate-in fade-in duration-100">
            <span className="truncate">
              Selected: <strong className="text-white">"{selectedText}"</strong>
            </span>
            {segment.text.includes(selectedText) && <SavePhrase key={selectedText} segmentId={segment.id} phrase={selectedText}/>}
            <button
              type="button"
              onClick={() => onSelectWord?.(selectedText)}
              className="ml-2 px-2.5 py-1 rounded bg-accent text-background font-bold text-[11px] hover:bg-accent/90 transition shadow-xs flex items-center gap-1 shrink-0"
            >
              <BookOpen className="w-3 h-3" />
              <span>Inspect in Contextual Dictionary</span>
            </button>
          </div>
        )}
      </div>

      {/* Contextual Dictation Action Bar */}
      <div className="dictation-toolbar flex items-center justify-between gap-3 flex-wrap pt-1">
        {isAnswerVisible ? (
          <>
            <div className="flex items-center space-x-2.5 flex-wrap gap-y-2">
              <button
                type="button"
                onClick={handleTryAgain}
                title="Start a fresh practice session for this sentence"
                aria-label="Try again"
                className="px-3.5 py-2 rounded-control text-xs font-semibold bg-surface-raised border border-border text-text-secondary hover:text-white transition flex items-center space-x-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try again</span>
              </button>
              {onReplay && (
                <button type="button" className="secondary-button py-2 px-3.5 text-xs" onClick={onReplay}>
                  Replay
                </button>
              )}
              {onToggleShadowing && (
                <button
                  type="button"
                  onClick={onToggleShadowing}
                  aria-label="Practice speaking"
                  className={`px-3.5 py-2 rounded-control text-xs font-semibold border transition flex items-center space-x-1.5 ${
                    isShadowingRecording
                      ? 'bg-rose-500 text-white border-rose-400 animate-pulse'
                      : 'bg-surface-raised border-border text-text-primary hover:border-accent hover:text-accent'
                  }`}
                >
                  <Mic className="w-3.5 h-3.5" />
                  <span>{isShadowingRecording ? 'Recording…' : 'Practice speaking'}</span>
                </button>
              )}
            </div>
            {(isCompleted || isRevealed) && !isLastSegment && (
              <button
                type="button"
                onClick={() => {
                  if (advanceTimerRef.current) {
                    clearTimeout(advanceTimerRef.current);
                    advanceTimerRef.current = null;
                  }
                  onNext?.(true);
                }}
                title="Advance to next sentence and play"
                aria-label="Advance to next"
                className="px-4 py-2 rounded-control text-xs font-bold bg-emerald-500 text-white hover:bg-emerald-600 transition shadow-lg shadow-emerald-500/20 flex items-center space-x-1.5 ml-auto"
              >
                <span>Next sentence</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </>
        ) : (
          <div className="dictation-actions flex items-center space-x-2.5 flex-wrap gap-y-2"
            onMouseDown={event=>{
              if (window.innerWidth<=760 && document.activeElement===textareaRef.current) event.preventDefault();
            }}>
            {/* Check Button */}
            <button
              type="button"
              onClick={() => handleCheck()}
              disabled={!draft.trim() || isChecking || isLoadingSession}
              title={
                !draft.trim()
                  ? 'Type what you hear before checking'
                  : isLoadingSession
                  ? 'Initializing practice session...'
                  : 'Evaluate dictation accuracy (Enter)'
              }
              aria-label="Check sentence"
              className="primary-button"
            >
              <Check className="w-3.5 h-3.5" />
              <span>{isChecking ? 'Checking...' : isLoadingSession ? 'Loading...' : 'Check'}</span>
            </button>

            {onReplay && <button type="button" className="secondary-button py-2 px-3.5 text-xs" onClick={onReplay}>Replay</button>}
            {/* Hint Button */}
            <button
              type="button"
              onClick={() => { void requestHint('letter'); }}
              disabled={isHinting}
              title="Reveal another letter of the current word (Alt+H)"
              aria-label="Get hint"
              className="px-3.5 py-2 rounded-control text-xs font-semibold bg-surface-raised border border-border text-text-secondary hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center space-x-1.5"
            >
              <Lightbulb className="w-3.5 h-3.5 text-amber-400" />
              <span>{isHinting ? 'Hinting...' : 'Hint'}</span>
            </button>

            {/* Reveal Button */}
            <button
              type="button"
              onClick={handleReveal}
              disabled={isRevealing}
              title="Reveal answer and unlock speaking practice"
              aria-label="Reveal sentence"
              className="px-3.5 py-2 rounded-control text-xs font-semibold bg-surface-raised border border-border text-text-secondary hover:text-white disabled:opacity-40 disabled:cursor-not-allowed transition flex items-center space-x-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>{isRevealing ? 'Revealing...' : 'Reveal answer'}</span>
            </button>

            {/* Try Again Button (Shown after failed check) */}
            {result && !result.is_exact && (
              <button
                type="button"
                onClick={handleTryAgain}
                title="Start a fresh practice session for this sentence"
                aria-label="Try again"
                className="px-3.5 py-2 rounded-control text-xs font-semibold bg-surface-raised border border-border text-text-secondary hover:text-white transition flex items-center space-x-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try again</span>
              </button>
            )}

            {/* Clear Draft Button */}
            <button
              type="button"
              onClick={() => setDraft(segment.id, '')}
              disabled={!draft}
              title={!draft ? 'Draft is currently empty' : 'Clear draft text'}
              aria-label="Clear draft"
              className="px-3 py-2 rounded-control text-xs font-semibold text-text-secondary hover:text-danger border border-border/60 hover:border-danger/40 bg-surface-raised disabled:opacity-30 disabled:cursor-not-allowed transition flex items-center space-x-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>
          </div>
        )}
      </div>

      {checkError && (
        <div role="alert" className="p-3 bg-danger/10 border border-danger/30 rounded-control text-xs text-danger flex items-center space-x-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{checkError}</span>
        </div>
      )}

      {showHelpModal && <DictationShortcuts onClose={() => setShowHelpModal(false)}/>}
    </div>
  );
};
