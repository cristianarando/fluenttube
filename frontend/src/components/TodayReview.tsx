import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays } from 'lucide-react';
import { apiClient } from '../api/client';
import type { ReviewContextDTO, ReviewItemDTO, ReviewQueueDTO, VideoSummaryDTO } from '../api/types';
import { AudioClip } from './AudioClip';
import { DismissMistake } from './ReviewActions';
import { PracticeDialog } from './PracticeDialog';

type ReviewTask = { target: ReviewContextDTO; source?: number };
type ReviewDraft = { text: string; sessionKey: string; submissionKey?: string; hint?: string };
const labels = {
  repeated: 'Repeated',
  assisted: 'With help',
  first_unseen: 'First try in a new context',
} as const;

export function ReviewStats({ stats }: Pick<ReviewQueueDTO, 'stats'>) {
  return <section aria-label="Review results" className="space-y-2">
    <p className="text-text-secondary">Exact matches out of attempts</p>
    <dl className="grid grid-cols-3 gap-2">
      {(Object.keys(labels) as (keyof typeof labels)[]).map(key => (
        <div key={key} className="border-t-2 border-accent/60 pt-2">
          <dt className="text-xs text-text-secondary">{labels[key]}</dt>
          <dd className="font-semibold tabular-nums">{stats[key].correct} / {stats[key].attempts}</dd>
        </div>
      ))}
    </dl>
    <p className="text-xs text-text-secondary">Only an unaided first check in a paired sentence with no recorded practice counts as a new context.</p>
  </section>;
}

function PairContext({ item, videos, close }: {
  item: ReviewItemDTO;
  videos: VideoSummaryDTO[];
  close: () => void;
}) {
  const client = useQueryClient();
  const [videoId, setVideoId] = useState(0);
  const [segmentId, setSegmentId] = useState(0);
  const video = useQuery({
    queryKey: ['video', videoId],
    queryFn: () => apiClient.getVideo(videoId),
    enabled: videoId > 0,
    retry: false,
  });
  const pair = useMutation({
    mutationFn: () => apiClient.pairContext(item.segment_id, segmentId),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['reviews'] });
      close();
    },
  });
  return <fieldset className="space-y-3 min-w-0" disabled={pair.isPending}>
    <legend>Choose a sentence with the same phrase in another clip. Use material you have permission to study.</legend>
    <label className="block">Context video
      <select className="block w-full mt-1 p-2 rounded-control border" value={videoId}
        onChange={event => { setVideoId(Number(event.target.value)); setSegmentId(0); }}>
        <option value={0}>Choose a video</option>
        {videos.map(v => <option key={v.id} value={v.id}>{v.title}</option>)}
      </select>
    </label>
    {video.isLoading && <p role="status">Loading sentences…</p>}
    {video.isError && <button className="secondary-button" onClick={() => void video.refetch()}>Retry loading sentences</button>}
    {video.data && <label className="block">Context sentence
      <select className="block w-full mt-1 p-2 rounded-control border" value={segmentId}
        onChange={event => setSegmentId(Number(event.target.value))}>
        <option value={0}>Choose a sentence</option>
        {video.data.segments.filter(segment => segment.id !== item.segment_id).map(segment =>
          <option key={segment.id} value={segment.id}>Sentence {segment.position + 1} · {segment.start_seconds.toFixed(1)}s{segment.completed || segment.revealed ? ' · Seen' : ''}</option>)}
      </select>
    </label>}
    {pair.error && <p role="alert" className="text-danger">{pair.error.message}</p>}
    <div className="flex flex-wrap gap-2">
      <button className="primary-button" disabled={!segmentId || video.isError} onClick={() => pair.mutate()}>Pair sentences</button>
      <button className="quiet-button" onClick={close}>Cancel</button>
    </div>
  </fieldset>;
}

function ReviewRow({ item, videos, open }: {
  item: ReviewItemDTO;
  videos: VideoSummaryDTO[];
  open: (task: ReviewTask) => void;
}) {
  const [pairing, setPairing] = useState(false);
  const choices = videos.filter(v => v.source_type !== 'unavailable' && v.segment_count > (v.id === item.video_id ? 1 : 0));
  const context = item.transfer;
  const date = new Date(item.due_at).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
  return <li className="space-y-2 py-4 border-t border-border">
    <p className="text-xs text-text-secondary">
      <time className={item.due ? 'text-accent' : ''} dateTime={item.due_at}>{item.due ? 'Due now' : date}</time>
      {' · '}{item.error_type === 'saved' ? 'Saved phrase' : item.error_type}{item.assisted && ' · With help'}
    </p>
    <h3 className="font-semibold">{item.title} · Sentence {item.position + 1}</h3>
    {!item.available && <p role="status" className="text-amber-300">Media missing. Restore the video from your backup to continue.</p>}
    <div className="flex flex-wrap gap-2">
      <button className="secondary-button" disabled={!item.available} onClick={() => open({ target: item })}>Review sentence</button>
      {context?.available && <button className="primary-button" onClick={() => open({ target: context, source: item.segment_id })}>
        Try new context
      </button>}
      {!pairing && choices.length > 0 &&
        <button className="quiet-button" onClick={() => setPairing(true)}>Choose another context</button>}
    </div>
    {context?.available
      ? <p className="text-xs text-text-secondary">Paired with {context.title} · Sentence {context.position + 1}</p>
      : <p className="text-xs text-text-secondary">New context pending. {context ? 'The paired clip is missing.' :
        choices.length ? 'Choose a different sentence to test recognition.' : 'Import a second clip to pair this phrase.'}</p>}
    {pairing && <PairContext item={item} videos={choices} close={() => setPairing(false)}/>}
  </li>;
}

// Keep unsubmitted text and request IDs together across retries without overwriting ordinary dictation drafts.
function ReviewExercise({ task: { target, source }, draft, back }: {
  task: ReviewTask;
  draft: ReviewDraft;
  back: () => void;
}) {
  const client = useQueryClient();
  const [answer, setAnswer] = useState(draft.text);
  const [hint, setHint] = useState(draft.hint);
  const session = () => apiClient.createSession(target.segment_id, { resume: false, client_request_id: draft.sessionKey });
  const help = useMutation({
    mutationFn: async () => apiClient.getHint((await session()).id, 0),
    onSuccess: response => {
      draft.hint = response.hint_prefix || response.hint_letter;
      setHint(draft.hint);
    },
  });
  const check = useMutation({
    mutationFn: async () => {
      draft.submissionKey ??= crypto.randomUUID();
      const current = await session();
      return apiClient.checkDictation(current.id, {
        input_text: answer,
        client_request_id: draft.submissionKey,
        review_segment_id: source,
      });
    },
    onSuccess: () => {
      draft.text = '';
      draft.hint = undefined;
      draft.sessionKey = crypto.randomUUID();
      draft.submissionKey = undefined;
      void client.invalidateQueries({ queryKey: ['reviews'] });
      void client.invalidateQueries({ queryKey: ['videos'] });
      void client.invalidateQueries({ queryKey: ['video', target.video_id] });
    },
  });
  const result = check.data;
  const busy = check.isPending || help.isPending;
  const input = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { input.current?.focus(); }, []);

  return <>
    <p className="eyebrow">{source ? 'New context' : 'Repeat practice'}</p>
    <h3 className="font-semibold">{target.title} · Sentence {target.position + 1}</h3>
    <AudioClip label="Review recording" src={apiClient.getReferenceAudioUrl(target.segment_id)} practice />
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      if (!busy && answer.trim() && !result) check.mutate();
    }}>
      <label className="block">Review answer
        <textarea ref={input} className="mt-1 p-3 block w-full rounded-control border" rows={3} maxLength={2000}
          placeholder="Write the whole sentence you hear" disabled={busy || !!result} value={answer}
          onChange={event => {
            draft.text = event.target.value;
            draft.submissionKey = undefined;
            setAnswer(draft.text);
          }}/>
      </label>
      {hint && <p role="status">The first word starts with “{hint}”. This attempt counts as assisted.</p>}
      {!result && <div className="flex flex-wrap gap-2">
        <button className="primary-button" disabled={busy || !answer.trim()}>Check answer</button>
        <button className="quiet-button" type="button" disabled={busy || !!hint}
          onClick={() => help.mutate()}>Show first letter</button>
      </div>}
      {result && <>
        <p role="status" className={result.is_exact ? 'text-emerald-300' : 'text-amber-300'}>
          {result.is_exact ? 'Exact match' : 'Different from the transcript'} · {result.score}% word match{result.assisted && ' · With help'}
        </p>
        {!result.is_exact && <>
          <p>The transcript may need correcting. Check it against the original in your library.</p>
          <DismissMistake attemptId={result.attempt_id}/>
        </>}
      </>}
      {(check.error || help.error) && <p role="alert" className="text-danger">{(check.error || help.error)?.message}</p>}
    </form>
    <button className="secondary-button" onClick={back}>Back to reviews</button>
  </>;
}

export function TodayReview({ videos }: { videos: VideoSummaryDTO[] }) {
  const [open, setOpen] = useState(false);
  const [task, setTask] = useState<ReviewTask>();
  const drafts = useRef(new Map<number, ReviewDraft>());
  const reviews = useQuery({
    queryKey: ['reviews'],
    queryFn: () => apiClient.getReviews(),
    refetchInterval: 60_000,
    retry: false,
    staleTime: 0,
    enabled: !task,
  });
  const due = reviews.data?.items.filter(item => item.due && item.available).length;
  const missing = reviews.data?.items.filter(item => item.due && !item.available).length;
  function start(next: ReviewTask) {
    const id = next.target.segment_id;
    if (!drafts.current.has(id)) drafts.current.set(id, { text: '', sessionKey: crypto.randomUUID() });
    setTask(next);
  }
  return <>
    <button type="button" className="secondary-button w-full flex-wrap" onClick={() => { setOpen(true); void reviews.refetch(); }}>
      <CalendarDays size={17}/> Today’s review
      {reviews.isError ? <span>Retry</span> : due != null && <span className="text-accent">{due} due</span>}
      {!reviews.isError && !!missing && <span className="text-amber-300">{missing} missing</span>}
    </button>
    {open && <PracticeDialog title="Today’s review" onClose={() => { setOpen(false); setTask(undefined); }}>
      {task
        ? <ReviewExercise task={task} draft={drafts.current.get(task.target.segment_id)!} back={() => setTask(undefined)} />
        : <>
          {reviews.isLoading && <p role="status">Loading reviews…</p>}
          {reviews.isError && <div role="alert">
            <p>Could not check the local review queue.</p>
            <button className="secondary-button" onClick={() => void reviews.refetch()}>Retry reviews</button>
          </div>}
          {reviews.data && !reviews.isError && <>
            <ReviewStats stats={reviews.data.stats} />
            {reviews.data.items.length === 0
              ? <p>Save a phrase or check a dictation to start reviewing difficult sentences.</p>
              : <ul>{reviews.data.items.map(item =>
                  <ReviewRow key={item.segment_id} item={item} videos={videos} open={start}/>)}</ul>}
          </>}
        </>}
    </PracticeDialog>}
  </>;
}
