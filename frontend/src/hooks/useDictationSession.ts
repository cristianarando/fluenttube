import { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient } from '../api/client';
import type { DictationResultDTO, SessionResponseDTO } from '../api/types';
import { useStudyStore } from '../stores/useStudyStore';

export function useDictationSession(segmentId: number, active: boolean) {
  const session = useStudyStore(state => state.sessions[segmentId]);
  const [loading, setLoading] = useState(false);
  const pending = useRef<{id:number; request:Promise<SessionResponseDTO>} | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const ensureSession = useCallback((id: number) => {
    const saved = useStudyStore.getState().sessions[id];
    if (saved) return Promise.resolve(saved);
    if (pending.current?.id === id) return pending.current.request;

    setLoading(true);
    const request = apiClient.createSession(id, { resume: true }).then(restored => {
      if (mounted.current && pending.current?.request === request) {
        const store = useStudyStore.getState();
        store.setSession(id, restored);
        if (restored.last_result) {
          store.setResult(id, restored.last_result as unknown as DictationResultDTO);
          store.setStaleDiff(id, (store.drafts[id] ?? '') !== restored.last_input);
        }
      }
      return restored;
    }).finally(() => {
      if (pending.current?.request === request) {
        pending.current = null;
        if (mounted.current) setLoading(false);
      }
    });
    pending.current = {id, request};
    return request;
  }, []);

  useEffect(() => {
    if (active && !session) void ensureSession(segmentId).catch(() => {});
  }, [segmentId, active, session, ensureSession]);

  return { session, ensureSession, loading, setLoading };
}
