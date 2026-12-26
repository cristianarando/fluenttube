import { fireEvent, waitFor, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { renderWithQueryClient } from './testUtils';
import entries from 'virtual:grammar-index';
import { OpenGrammar } from '../src/grammar/GrammarButton';
import { advancedTasks, goals } from '../src/components/advancedTasks';
import { AdvancedPractice } from '../src/components/InterviewPractice';
import { LearningProgress } from '../src/components/LearningProgress';
import { LibraryPage } from '../src/pages/LibraryPage';
import { apiClient } from '../src/api/client';
import { readPendingImport, rememberImport } from '../src/utils/pendingImport';

const lesson = {
  id: 1,
  title: 'Private seminar recording',
  source_key: 'local:sample',
  source_type: 'local' as const,
  created_at: '2026-01-01',
  completed_count: 2,
  segment_count: 5,
  duration_seconds: 12,
  transcription_source: 'local_asr',
};
const stats = {
  assisted: { attempts: 2, correct: 1 },
  repeated: { attempts: 3, correct: 2 },
  first_unseen: { attempts: 0, correct: 0 },
};
beforeEach(() => {
  localStorage.clear();
  vi.spyOn(apiClient, 'getVideos').mockResolvedValue({ items: [], total: 0 });
  vi.spyOn(apiClient, 'getLocalImports').mockResolvedValue([]);
  vi.spyOn(apiClient, 'getReviews').mockResolvedValue({ items: [], stats });
});
afterEach(() => vi.restoreAllMocks());

it('opens advanced practice with storage blocked and safely tolerates failed import caching', async () => {
  vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
    throw new DOMException('Blocked', 'SecurityError');
  });
  expect(readPendingImport()).toBeUndefined();
  expect(() => rememberImport('job')).not.toThrow();
  expect(() => rememberImport(null)).not.toThrow();
  renderWithQueryClient(<LibraryPage onSelectVideo={vi.fn()} />);
  expect(await screen.findByText('Your study library is empty')).toBeVisible();
  expect(screen.getByText(/storage is disabled/)).toBeVisible();
  expect(screen.getByRole('button', { name: /B2 interview practice/i })).toBeVisible();
});

it('only recommends playable clips while retaining access to earlier lessons', async () => {
  const select = vi.fn();
  vi.mocked(apiClient.getVideos).mockResolvedValue({
    items: [
      { ...lesson, source_type: 'unavailable' },
      { ...lesson, id: 2, title: 'Ready', completed_count: 0 },
    ],
    total: 2,
  });
  renderWithQueryClient(<LibraryPage onSelectVideo={select} />);
  const next = within(await screen.findByRole('region', { name: 'Your next practice' }));
  expect(await next.findByRole('heading', { name: 'Ready' })).toBeVisible();
  fireEvent.click(next.getByRole('button'));
  expect(select).toHaveBeenCalledWith(2);
  fireEvent.click(screen.getByRole('button', { name: 'Open lesson' }));
  expect(select).toHaveBeenLastCalledWith(1);
});

it('keeps the learning menu available when the library is empty', async () => {
  renderWithQueryClient(<LibraryPage section="library" onSelectVideo={vi.fn()} />);
  const nav = within(screen.getByRole('navigation', { name: 'Learning' }));
  expect(nav.getByRole('link', { name: 'Today' })).toHaveAttribute('href', '#/');
  expect(nav.getByRole('link', { name: 'Library' })).toHaveAttribute('aria-current', 'page');
  expect(nav.getByRole('link', { name: 'Progress' })).toHaveAttribute('href', '#/progress');
  expect(await screen.findByText('Your study library is empty')).toBeVisible();
  expect(screen.queryByText('English practice')).toBeNull();
});

it('links every advanced task to its level and keeps the model optional', () => {
  const open = vi.fn();
  renderWithQueryClient(
    <OpenGrammar.Provider value={open}>
      <AdvancedPractice />
    </OpenGrammar.Provider>,
  );
  for (const goal of goals)
    expect(advancedTasks.filter((t) => t.goal === goal).map((t) => t.level)).toEqual(['B2', 'C1', 'C2']);
  for (const task of advancedTasks) {
    fireEvent.click(screen.getByRole('button', { name: task.goal }));
    expect(entries.find((e) => e.id === task.lesson)?.level).toBe(task.level);
    fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + task.level) }));
    expect(screen.queryByText(task.example)).toBeNull();
    fireEvent.click(screen.getByText('Show intent'));
    expect(screen.getByText(task.intent)).toBeVisible();
    fireEvent.click(screen.getByText('Show structure'));
    expect(screen.getByText(task.form)).toBeVisible();
    fireEvent.click(screen.getByText('Show an example'));
    expect(screen.getByText(task.example)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /Review grammar/ }));
    expect(open).toHaveBeenLastCalledWith(expect.any(HTMLElement), task.lesson);
    fireEvent.click(screen.getByRole('button', { name: 'Close practice' }));
  }
});

it('practises a new situation without showing the model and preserves both temporary answers', () => {
  renderWithQueryClient(<AdvancedPractice />);
  fireEvent.click(screen.getByRole('button', { name: /C1 report a shift/i }));
  const input = () => screen.getByRole('textbox');
  const advance = () => {
    fireEvent.click(screen.getByRole('button', { name: 'Check my response' }));
    fireEvent.click(screen.getByRole('button', { name: 'Try a new situation' }));
  };
  fireEvent.change(input(), { target: { value: 'The six point gap may reflect prior skill.' } });
  advance();
  expect(input()).toHaveValue('');
  expect(screen.queryByText('Show an example')).toBeNull();
  fireEvent.change(input(), { target: { value: 'The response rate may differ.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Back to first situation' }));
  expect(input()).toHaveValue('The six point gap may reflect prior skill.');
  advance();
  expect(input()).toHaveValue('The response rate may differ.');
  expect(apiClient.getReviews).not.toHaveBeenCalled();
});

it('exports only cumulative counts and distinguishes missing evidence from incorrect answers', async () => {
  renderWithQueryClient(<LearningProgress videos={[lesson]} />);
  const link = await screen.findByRole('link', { name: 'Download summary' });
  const text = decodeURIComponent(link.getAttribute('href')!);
  expect(text).toContain('Sentences completed: 2 / 5');
  expect(text).toContain('First try in a new context: 0 / 0');
  expect(text).toContain('With help: 1 / 2');
  expect(text).not.toContain(lesson.title);
  expect(text).not.toContain(lesson.source_key);
});

it('withholds the summary on a failed request and retries', async () => {
  vi.mocked(apiClient.getReviews).mockRejectedValueOnce(new Error('offline'));
  renderWithQueryClient(<LearningProgress videos={[lesson]} />);
  const retry = await screen.findByRole('button', { name: 'Retry reviews' });
  expect(screen.queryByRole('link', { name: 'Download summary' })).toBeNull();
  fireEvent.click(retry);
  expect(await screen.findByRole('link', { name: 'Download summary' })).toBeVisible();
});

it('restores a goal, explicitly saved drafts and a delayed prompt without a model', () => {
  const click = (name: string) => fireEvent.click(screen.getByText(name));
  const task = advancedTasks.find((t) => t.goal === 'Travel' && t.level === 'C2')!;
  const page = renderWithQueryClient(<AdvancedPractice />);
  click('Travel');
  click(task.title);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Even if it rains' } });
  click('Check my response');
  click('Review in two days');
  fireEvent.change(screen.getByLabelText(/Expression to recall/), { target: { value: 'even if' } });
  click('Schedule in this browser');
  click('Try a new situation');
  fireEvent.change(screen.getByPlaceholderText('Answer in your own words'), {
    target: { value: 'A second answer' },
  });
  click('Save drafts');
  page.unmount();
  const next = renderWithQueryClient(<AdvancedPractice />);
  expect(screen.queryByText('Due for recall')).toBeNull();
  click(task.title);
  expect(screen.getByRole('textbox')).toHaveValue('Even if it rains');
  click('Check my response');
  click('Try a new situation');
  expect(screen.getByRole('textbox')).toHaveValue('A second answer');
  click('Delete saved drafts');
  expect(screen.getByRole('textbox')).toHaveValue('');
  expect(localStorage.getItem('fluenttube.responses.' + task.lesson)).toBeNull();
  next.unmount();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 3 * 86400000);
  renderWithQueryClient(<AdvancedPractice />);
  fireEvent.click(screen.getByRole('button', { name: /Review C2/ }));
  expect(screen.getByText(task.later)).toBeVisible();
  expect(screen.queryByText('Show intent')).toBeNull();
  expect(screen.queryByText('even if')).toBeNull();
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'A new response' } });
  click('Check my response');
  expect(screen.getByText(/Expression to recall · even if/)).toBeVisible();
  click('Finish review');
  expect(screen.queryByText('Due for recall')).toBeNull();
});

it('returns to the filtered library page and restores keyboard focus to the chosen clip', async () => {
  const items = Array.from({ length: 40 }, (_, id) => ({ ...lesson, id: id+1, title: 'Podcast '+(id+1) }));
  vi.mocked(apiClient.getVideos).mockResolvedValue({items, total: items.length});
  const location = {current: undefined};
  const home = () => renderWithQueryClient(<LibraryPage section="library" location={location} onSelectVideo={vi.fn()}/>);
  const before = home();
  fireEvent.change(await screen.findByLabelText('Search videos'),{target:{value:'Pod'}});
  fireEvent.click(screen.getByText('In progress'));
  fireEvent.click(screen.getByText('A–Z'));
  fireEvent.click(screen.getByText('Next'));
  const clip = screen.getAllByText(/^Podcast /)[1];
  const title = clip.textContent!;
  fireEvent.click(within(clip.closest('article')!).getByRole('button',{name:'Continue Practice'}));
  before.unmount();
  home();
  const restored = await screen.findByText(title);
  expect(screen.getByLabelText('Search videos')).toHaveValue('Pod');
  expect(screen.getByText('In progress')).toHaveAttribute('aria-checked','true');
  expect(screen.getByText('A–Z')).toHaveAttribute('aria-checked','true');
  await waitFor(() => expect(within(restored.closest('article')!).getByRole('button',{name:'Continue Practice'})).toHaveFocus());
});
