import {useEffect, useRef, useState} from 'react';
import {apiClient} from '../api/client';
import {useStudyStore} from '../stores/useStudyStore';

export function useMistakeReview(videoId: number, suspended: boolean) {
  const [sentences, setSentences] = useState<number[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef<symbol | null>(null);

  useEffect(() => {
    setBusy(false);
    return () => { pending.current = null; };
  }, [videoId, suspended]);

  async function open(segmentId?: number) {
    const initial = useStudyStore.getState();
    if (pending.current || suspended || initial.isRecording || initial.video?.id !== videoId) return;
    const request = Symbol();
    const isCurrent = () => {
      const state = useStudyStore.getState();
      return pending.current === request && !state.isRecording && state.video?.id === videoId
        && state.activeSegmentId === initial.activeSegmentId;
    };
    pending.current = request;
    setBusy(true);
    setMessage('');
    try {
      if (segmentId === undefined) {
        const {segment_ids} = await apiClient.getMistakes(videoId);
        if (!isCurrent()) return;
        if (!segment_ids.length) {
          setMessage('No mistakes to review in this video yet.');
          return;
        }
        setSentences(segment_ids);
        segmentId = segment_ids[0];
      }
      const target = initial.video.segments.find(sentence => sentence.id === segmentId);
      if (!target) return;
      const resume = (!target.completed && !target.revealed) || initial.retryingSegmentId === segmentId;
      const session = resume ? await apiClient.createSession(segmentId, {resume: true}) : await apiClient.createSession(segmentId);
      if (!isCurrent()) return;
      const state = useStudyStore.getState();
      state.selectSegment(segmentId);
      state.setSession(segmentId, session);
      if (!resume) {
        if (!state.staleDiffs[segmentId]) state.setDraft(segmentId, '');
        state.setResult(segmentId, null);
        if (state.staleDiffs[segmentId]) state.setStaleDiff(segmentId, true);
      }
      state.setRetryingSegmentId(segmentId);
      state.setActiveStep('dictate');
    } catch (error) {
      if (isCurrent()) setMessage(error instanceof Error ? error.message : 'Could not open the review.');
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setBusy(false);
      }
    }
  }

  function reset(message = '') {
    pending.current = null;
    setBusy(false);
    setSentences([]);
    setMessage(message);
  }

  return {sentences, busy, message, open, reset};
}
