import {useCallback, useEffect, useRef, useState} from 'react';
import {apiClient} from '../../api/client';
import type {SessionResponseDTO} from '../../api/types';
import {useStudyStore} from '../../stores/useStudyStore';
import type {DisplayToken} from '../../utils/aligner';

interface HintOptions {
  segmentId: number;
  tokens: DisplayToken[];
  matched: ReadonlySet<number>;
  disabled: boolean;
  ensureSession: (id: number) => Promise<SessionResponseDTO>;
  onFill: () => void;
}

export function useDictationHints({segmentId, tokens, matched, disabled, ensureSession, onFill}: HintOptions) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const pending = useRef<symbol | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const clearMessage = useCallback(() => {
    clearTimeout(timer.current);
    setMessage(null);
  }, []);

  useEffect(() => {
    setBusy(false);
    clearMessage();
    return () => {
      pending.current = null;
      clearTimeout(timer.current);
    };
  }, [segmentId, disabled, clearMessage]);

  const requestHint = useCallback(async (mode: 'letter' | 'word') => {
    if (disabled || pending.current) return;
    const token = tokens.find(word => !matched.has(word.index));
    clearMessage();
    if (!token) {
      if (mode === 'letter') {
        setMessage('No more hints available for this sentence.');
        timer.current = setTimeout(clearMessage, 3000);
      }
      return;
    }

    const request = Symbol();
    pending.current = request;
    setBusy(true);
    const draft = useStudyStore.getState().drafts[segmentId] ?? '';
    try {
      const session = await ensureSession(segmentId);
      if (pending.current !== request) return;
      const previous = session.hinted_prefixes?.[token.index]
        ?? (session.hinted_display_indices.includes(token.index) ? token.text.slice(0, 1) : '');
      const length = mode === 'word' ? token.text.length : Math.min(token.text.length, previous.length + 1);
      const hint = await apiClient.getHint(session.id, token.index, length);
      const store = useStudyStore.getState();
      const current = store.sessions[segmentId];
      if (pending.current !== request || current?.id !== session.id) return;
      store.setSession(segmentId, {
        ...current,
        hinted_display_indices: hint.hinted_display_indices,
        hinted_prefixes: {
          ...current.hinted_prefixes,
          [token.index]: hint.hint_prefix || token.text.slice(0, length),
        },
      });
      // A delayed hint must not overwrite text the learner has already edited.
      if (mode === 'word' && (store.drafts[segmentId] ?? '') === draft) {
        const prefix = tokens.slice(0, tokens.indexOf(token) + 1).map(word => word.text);
        store.setDraft(segmentId, prefix.join(' ') + ' ');
        store.setStaleDiff(segmentId, true);
        onFill();
        setMessage('Hint: "' + token.text + '"');
        timer.current = setTimeout(clearMessage, 2000);
      }
    } catch (error) {
      if (pending.current === request) setMessage(error instanceof Error ? error.message : 'Could not load the hint. Try again.');
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }, [disabled, tokens, matched, clearMessage, segmentId, ensureSession, onFill]);

  return {requestHint, busy, message, clearMessage};
}
