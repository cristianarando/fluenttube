import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQueryClient } from './testUtils';
import { apiClient } from '../src/api/client';
import type { ReviewQueueDTO, ReviewItemDTO, VideoDetailDTO } from '../src/api/types';
import { TodayReview } from '../src/components/TodayReview';
import { InterviewPractice } from '../src/components/InterviewPractice';
import { SavePhrase, ExpressionPicker } from '../src/components/ReviewActions';

const video: VideoDetailDTO = {
  id: 1, source_type: 'local', source_key: 'local:1', title: 'Interview',
  duration_seconds: 3, segment_count: 1, completed_count: 0,
  transcription_source: 'local_asr', created_at: '2026-01-01',
  segments: [{
    id: 10, video_id: 1, text: 'We could have caught it.', position: 0,
    start_seconds: 0, end_seconds: 3, timing_quality: 'word',
    completed: false, revealed: false, shadowing_unlocked: false,
  }],
};
const second = {
  ...video, id: 2, title: 'Retrospective', source_key: 'local:2',
  segments: [{ ...video.segments[0], id: 20, video_id: 2, text: 'I could have explained it.' }],
};
const item: ReviewItemDTO = {
  video_id: video.id, segment_id: 10, position: 0, title: video.title, available: true,
  phrase: 'could have', assisted: false, revision_id: 12, error_type: 'omission',
  attempt_id: 3, due_at: '2026-01-02T00:00:00Z', due: true, transfer: null,
};
const queue: ReviewQueueDTO = {
  items: [item],
  stats: {
    repeated: { attempts: 10, correct: 9 },
    assisted: { attempts: 5, correct: 2 },
    first_unseen: { attempts: 1, correct: 0 },
  },
};
const result = {
  attempt_id: 100, assisted: false, rules_version: '1', is_exact: false,
  completed: false, shadowing_unlocked: false, score: 40, distance: 3, alignment: [],
};

async function open() {
  fireEvent.click(await screen.findByRole('button', { name: /Today’s review/ }));
}

describe('Review across the library', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    vi.spyOn(apiClient, 'getReviews').mockResolvedValue(queue);
    vi.spyOn(apiClient, 'createSession').mockImplementation(async segment_id => ({
      id: 'fresh', segment_id, hinted_display_indices: [], last_input: '',
      answer_revealed: false, created_at: '2026-01-01',
    }));
  });

  it('saves a phrase in one action and leaves failed saves retryable', async () => {
    const save = vi.spyOn(apiClient, 'savePhrase').mockRejectedValueOnce(new Error('Server offline')).mockResolvedValue({ok: true});
    renderWithQueryClient(<SavePhrase segmentId={10} phrase="could have"/>);
    const button = screen.getByRole('button', {name: 'Save selected phrase'});
    fireEvent.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Server offline');
    fireEvent.click(button);
    expect(await screen.findByRole('status')).toHaveTextContent('Saved for review');
    expect(save).toHaveBeenLastCalledWith(10, 'could have');
  });

  it('pairs clips by number without leaking the transfer answer and keeps outcome counts separate', async () => {
    vi.spyOn(apiClient, 'getVideo').mockResolvedValue(second);
    const pair = vi.spyOn(apiClient, 'pairContext').mockImplementation(async () => {
      vi.mocked(apiClient.getReviews).mockResolvedValue({
        ...queue, items: [{...item, transfer: {video_id: 2, segment_id: 20, title: second.title, position: 0, available: true}}],
      });
      return {ok: true};
    });
    const check = vi.spyOn(apiClient, 'checkDictation').mockResolvedValue(result);
    renderWithQueryClient(<TodayReview videos={[video, second]}/>);
    await open();
    fireEvent.click(await screen.findByRole('button', {name: 'Choose another context'}));
    fireEvent.change(screen.getByLabelText('Context video'), { target: {value: 2} });
    fireEvent.change(await screen.findByLabelText('Context sentence'), { target: {value: 20} });
    expect(screen.queryByText(second.segments[0].text)).toBeNull();
    fireEvent.click(screen.getByRole('button', {name: 'Pair sentences'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Try new context'}));
    expect(pair).toHaveBeenCalledWith(10, 20);
    expect(screen.getByLabelText('Review recording')).toHaveAttribute('src', apiClient.getReferenceAudioUrl(20));
    expect(screen.queryByText(second.segments[0].text)).toBeNull();
    const input = screen.getByRole('textbox', {name: 'Review answer'});
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: {value: 'I could have'} });
    fireEvent.click(screen.getByRole('button', {name: 'Check answer'}));
    expect(await screen.findByRole('status')).toHaveTextContent('Different from the transcript');
    expect(apiClient.createSession).toHaveBeenCalledWith(20, expect.objectContaining({resume: false}));
    expect(check).toHaveBeenCalledWith('fresh', expect.objectContaining({review_segment_id: 10, input_text: 'I could have'}));
    fireEvent.click(screen.getByRole('button', {name: 'Back to reviews'}));
    expect(await screen.findByText('9 / 10')).toBeVisible();
    expect(screen.getByText('2 / 5')).toBeVisible();
    expect(screen.getByText('0 / 1')).toBeVisible();
    expect(screen.queryByText(/mastery/i)).toBeNull();
  });

  it('retains pending text, hint status and idempotency keys across a connection failure and navigation', async () => {
    vi.spyOn(apiClient, 'getHint').mockResolvedValue({hint_letter: 'W', display_token_index: 0, hinted_display_indices: [0]});
    const check = vi.spyOn(apiClient, 'checkDictation').mockRejectedValueOnce(new Error('Retry the request'))
      .mockResolvedValue({...result, assisted: true, is_exact: true, score: 100});
    renderWithQueryClient(<TodayReview videos={[video]}/>);
    await open();
    expect(await screen.findByText(/New context pending/)).toHaveTextContent('Import a second clip');
    fireEvent.click(screen.getByRole('button', {name: 'Review sentence'}));
    fireEvent.click(screen.getByRole('button', {name: 'Show first letter'}));
    expect(await screen.findByRole('status')).toHaveTextContent('counts as assisted');
    fireEvent.change(screen.getByLabelText('Review answer'), { target: {value: video.segments[0].text} });
    fireEvent.click(screen.getByRole('button', {name: 'Check answer'}));
    expect(await screen.findByRole('alert')).toHaveTextContent('Retry the request');
    fireEvent.click(screen.getByRole('button', {name: 'Back to reviews'}));
    fireEvent.click(await screen.findByRole('button', {name: 'Review sentence'}));
    expect(screen.getByLabelText('Review answer')).toHaveValue(video.segments[0].text);
    fireEvent.click(screen.getByRole('button', {name: 'Check answer'}));
    expect(await screen.findByText(/Exact match/)).toHaveTextContent('With help');
    expect(check.mock.calls[1]).toEqual(check.mock.calls[0]);
    expect(vi.mocked(apiClient.createSession).mock.calls[0]).toEqual(vi.mocked(apiClient.createSession).mock.calls[2]);
  });

  it('keeps missing clips visible and disables playback', async () => {
    vi.mocked(apiClient.getReviews).mockResolvedValue({...queue, items: [{...item, available: false}]});
    renderWithQueryClient(<TodayReview videos={[video]}/>);
    expect(await screen.findByRole('button', {name: /Today’s review 0 due 1 missing/})).toBeVisible();
    await open();
    expect(await screen.findByRole('button', {name: 'Review sentence'})).toBeDisabled();
    expect(screen.getByText(/Media missing/)).toBeVisible();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('supports an original response and retry without using dictation or requiring a microphone', async () => {
    const check = vi.spyOn(apiClient, 'checkDictation');
    renderWithQueryClient(<InterviewPractice/>);
    fireEvent.click(screen.getByRole('button', {name: 'B2 interview practice'}));
    const answer = screen.getByRole('textbox');
    fireEvent.change(answer, {target: {value: 'A smaller patch would have helped.'}});
    fireEvent.click(screen.getByRole('button', {name: 'Check my response'}));
    expect(screen.getByRole('status')).toHaveTextContent('Read your answer aloud');
    fireEvent.click(screen.getByRole('button', {name: 'Try again'}));
    expect(answer).toHaveFocus();
    expect(answer).toHaveValue('A smaller patch would have helped.');
    fireEvent.click(screen.getByRole('button', {name: 'Record my response'}));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('still practise in writing'));
    expect(check).not.toHaveBeenCalled();
  });
});

it('saves the exact original expression using keyboard-accessible range selectors', async()=>{
  const save=vi.spyOn(apiClient,'savePhrase').mockResolvedValue({ok:true});
  renderWithQueryClient(<ExpressionPicker segmentId={18} text="They could’ve, in fact, won."/>);
  fireEvent.click(screen.getByText('Save an expression'));
  fireEvent.change(screen.getByLabelText('From word'),{target:{value:1}});
  fireEvent.change(screen.getByLabelText('Through word'),{target:{value:3}});
  fireEvent.click(screen.getByText('Save selected phrase'));
  await waitFor(()=>expect(save).toHaveBeenCalledWith(18,'could’ve, in fact'));
});

it('groups repeated omissions, explains the form, and resolves a checked sentence',async()=>{
  const mistake={...item,attempt_id:3,word:'have',operation:'omission' as const,answer:'We could caught it.',sentence:video.segments[0].text};
  vi.spyOn(apiClient,'getNotebook').mockResolvedValue({cards:[],mistakes:[mistake,{...mistake,video_id:2,segment_id:20,attempt_id:4}]});
  const change=vi.spyOn(apiClient,'changeReview').mockResolvedValue({ok:true});
  renderWithQueryClient(<TodayReview videos={[video,second]}/>);
  fireEvent.click(screen.getByText('Notebook'));
  fireEvent.click(await screen.findByText(/Missing · have · 2 sentences · 2 clips/));
  expect(screen.getByText(/After a modal/)).toBeVisible();
  fireEvent.change(screen.getByRole('textbox'),{target:{value:'have'}});
  fireEvent.click(screen.getByText('Check missing word'));
  expect(screen.getByRole('status')).toHaveTextContent('Correct.');
  fireEvent.click(screen.getAllByText('Resolve sentence')[0]);
  await waitFor(()=>expect(change).toHaveBeenCalledWith('resolve',mistake));
});

it('edits the example and starts a matching context from a card without showing its transcript',async()=>{
  const card={...item,id:'card',sentence:video.segments[0].text,example:''};
  localStorage.setItem('fluenttube.confidence.card.Sure.independent', JSON.stringify({total:3, missed:2}));
  localStorage.setItem('fluenttube.confidence.card.Sure.assisted', JSON.stringify({total:9, missed:0}));
  vi.spyOn(apiClient,'getNotebook').mockResolvedValue({cards:[card],mistakes:[]});
  const update=vi.spyOn(apiClient,'updateExample').mockResolvedValue({ok:true});
  vi.spyOn(apiClient,'getMatches').mockResolvedValue([{...item,video_id:2,segment_id:20,title:second.title}]);
  const pair=vi.spyOn(apiClient,'pairExpression').mockResolvedValue({ok:true});
  renderWithQueryClient(<TodayReview videos={[video,second]}/>);
  fireEvent.click(screen.getByText('Notebook'));
  fireEvent.click(await screen.findByText('Expressions'));
  expect(await screen.findByText('Sure · 1 of 3 correct')).toBeVisible();
  fireEvent.change(await screen.findByLabelText('My example'),{target:{value:'I could have called.'}});
  fireEvent.click(screen.getByText('Save example'));
  await waitFor(()=>expect(update).toHaveBeenCalledWith('card','I could have called.'));
  fireEvent.click(screen.getByText('Find other clips'));
  fireEvent.click(await screen.findByText(/Practise · Retrospective/));
  expect(await screen.findByLabelText('Review answer')).toHaveFocus();
  expect(screen.queryByText(second.segments[0].text)).toBeNull();
  expect(pair).toHaveBeenCalledWith('card',20);
});

it('limits the day, postpones without a check and compares optional confidence after a result',async()=>{
  localStorage.clear();
  vi.spyOn(apiClient,'getReviews').mockResolvedValue({...queue,items:[item,{...item,segment_id:20}]});
  vi.spyOn(apiClient,'createSession').mockResolvedValue({id:'fresh',segment_id:10,hinted_display_indices:[],last_input:'',answer_revealed:false,created_at:'2026-01-01'});
  const check=vi.spyOn(apiClient,'checkDictation').mockResolvedValue(result);
  const change=vi.spyOn(apiClient,'changeReview').mockResolvedValue({ok:true});
  renderWithQueryClient(<TodayReview videos={[video]}/>);
  await open();
  fireEvent.change(await screen.findByLabelText('Daily review limit'),{target:{value:1}});
  expect(screen.getAllByText('Review sentence')).toHaveLength(1);
  fireEvent.click(screen.getByText('Postpone one day'));
  await waitFor(()=>expect(change).toHaveBeenCalledWith('postpone',item));
  expect(check).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Review sentence'));
  fireEvent.click(screen.getByText('Sure'));
  fireEvent.change(screen.getByLabelText('Review answer'),{target:{value:'We could'}});
  fireEvent.click(screen.getByText('Check answer'));
  expect(await screen.findByText(/1 missed out of 1 marked/)).toBeVisible();
  fireEvent.click(screen.getByText('Back to reviews'));
  expect(screen.getByText(/0 left today/)).toBeVisible();
  fireEvent.click(screen.getByText('Show all reviews'));
  expect(screen.getAllByText('Review sentence')).toHaveLength(2);
});
