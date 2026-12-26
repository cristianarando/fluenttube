import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, BookOpen } from 'lucide-react';
import { apiClient } from '../api/client';
import type { ReviewContextDTO, ReviewItemDTO, ReviewQueueDTO, VideoSummaryDTO } from '../api/types';
import { AudioClip } from './AudioClip';
import { DismissMistake } from './ReviewActions';
import { PracticeDialog } from './PracticeDialog';

import { Notebook } from './Notebook';
import { writeLocal } from '../utils/localPreferences';
import { compareConfidence, dailyCount, limits, readLimit, recordReview, type Confidence } from '../utils/reviewPreferences';

type ReviewTask = { target: ReviewContextDTO; source?: number; identity: string; expression?: string };
type ReviewDraft = { text: string; sessionKey: string; submissionKey?: string; hint?: string; confidence?: Confidence };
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
  const client = useQueryClient();
  const postpone=useMutation({
    mutationFn:()=>apiClient.changeReview('postpone',item),
    onSuccess:()=>client.invalidateQueries({queryKey:['reviews']}),
  });
  const identity=[item.video_id,item.segment_id,item.revision_id].join('.');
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
      <button className="secondary-button" disabled={!item.available} onClick={() => open({ target: item, identity, expression: item.phrase })}>Review sentence</button>
      {context?.available && <button className="primary-button" onClick={() => open({ target: context, source: item.segment_id, identity, expression: item.phrase })}>
        Try new context
      </button>}
      {item.due && item.available && <button className="quiet-button" disabled={postpone.isPending}
        onClick={()=>postpone.mutate()}>Postpone one day</button>}
      {postpone.error && <p role="alert">{postpone.error.message}</p>}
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
function ReviewExercise({ task: { target, source, identity, expression }, draft, back }: {
  task: ReviewTask;
  draft: ReviewDraft;
  back: () => void;
}) {
  const client = useQueryClient();
  const [answer, setAnswer] = useState(draft.text);
  const [hint, setHint] = useState(draft.hint);
  const [confidence,setConfidence]=useState(draft.confidence);
  const [feedback,setFeedback]=useState('');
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
    onSuccess: result => {
      recordReview();
      if(confidence) {
        const key=['confidence',identity,confidence,result.assisted?'assisted':'independent'].join('.');
        setFeedback(compareConfidence(key,confidence,result.is_exact));
      }
      draft.confidence=undefined;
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
      {!result && <div className="flex items-center flex-wrap gap-2" role="group" aria-label="Confidence">
        <span className="text-text-secondary">Confidence (optional)</span>
        {(['Sure','Unsure'] as const).map(choice=><button type="button" key={choice} disabled={busy}
          className="secondary-button" aria-pressed={confidence===choice} onClick={()=>{
            draft.confidence=confidence===choice ? undefined : choice;
            setConfidence(draft.confidence);
          }}>{choice}</button>)}
      </div>}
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
        {feedback && <div className="space-y-1"><p>{feedback}</p>
          {expression && <p className="text-text-secondary">Target · {expression}</p>}
        </div>}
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
  const drafts = useRef(new Map<string, ReviewDraft>());
  const [notebook,setNotebook]=useState(false);
  const [limit,setLimit]=useState(readLimit);
  const [all,setAll]=useState(false);
  const returnTo=useRef<HTMLElement|null>(null);
  const listHeader=useRef<HTMLSelectElement>(null);
  function back() {
    setTask(undefined);
    requestAnimationFrame(()=>listHeader.current?.focus());
  }
  const draftKey=(t:ReviewTask)=>[t.identity,t.target.segment_id,t.source??'repeat'].join(':');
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
  const remaining=Math.max(0,limit-dailyCount());
  const capped=limit>0 && !all;
  const items=reviews.data?.items??[];
  const visible=capped ? items.filter(i=>i.due && i.available).slice(0,remaining) : items;
  function start(next: ReviewTask) {
    const id = draftKey(next);
    if (!drafts.current.has(id)) drafts.current.set(id, { text: '', sessionKey: crypto.randomUUID() });
    setTask(next);
  }
  return <>
    <button type="button" className="secondary-button w-full flex-wrap" onClick={event => { returnTo.current=event.currentTarget; setOpen(true); void reviews.refetch(); }}>
      <CalendarDays size={17}/> Today’s review
      {reviews.isError ? <span>Retry</span> : due != null && <span className="text-accent">{due} due</span>}
      {!reviews.isError && !!missing && <span className="text-amber-300">{missing} missing</span>}
    </button>
    <button type="button" className="secondary-button w-full" onClick={event=>{returnTo.current=event.currentTarget;setNotebook(true);}}>
      <BookOpen size={17}/> Notebook
    </button>
    {notebook && <Notebook close={()=>setNotebook(false)} start={(target,card)=>{
      setNotebook(false);
      start({target,source:card.segment_id,identity:card.id,expression:card.phrase});
      setOpen(true);
    }}/>}
    {open && <PracticeDialog title="Today’s review" onClose={() => {
      setOpen(false); setTask(undefined);setAll(false);
      requestAnimationFrame(()=>returnTo.current?.focus());
    }}>
      {task
        ? <ReviewExercise task={task} draft={drafts.current.get(draftKey(task))!} back={back} />
        : <>
          {reviews.isLoading && <p role="status">Loading reviews…</p>}
          {reviews.isError && <div role="alert">
            <p>Could not check the local review queue.</p>
            <button className="secondary-button" onClick={() => void reviews.refetch()}>Retry reviews</button>
          </div>}
          {reviews.data && !reviews.isError && <>
            <ReviewStats stats={reviews.data.stats} />
            <div className="space-y-1">
              <label className="flex gap-3 items-center">Daily review limit
                <select ref={listHeader} className="border p-2 rounded-control" value={limit}
                  onChange={e=>{const value=Number(e.target.value);setLimit(value);setAll(false);writeLocal('review.limit',value);}}>
                  {limits.map(value=><option key={value} value={value}>{value||'Unlimited'}</option>)}
                </select>
              </label>
              {limit>0 && <>
                <p>{remaining} left today · Extra reviews stay queued.</p>
                <button className="quiet-button" onClick={()=>setAll(!all)}>{all?'Use daily limit':'Show all reviews'}</button>
              </>}
            </div>
            {items.length === 0
              ? <p>Save a phrase or check a dictation to start reviewing difficult sentences.</p>
              : visible.length===0 ? <p>No more reviews due within today’s limit.</p>
              : <ul>{visible.map(item =>
                  <ReviewRow key={item.segment_id} item={item} videos={videos} open={start}/>)}</ul>}
          </>}
        </>}
    </PracticeDialog>}
  </>;
}
