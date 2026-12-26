import { fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import GrammarReader from '../src/grammar/GrammarReader';
import { CompareExamples } from '../src/grammar/CompareExamples';
import { lookup, readPosition } from '../src/grammar/navigation';
import { readStudy } from '../src/grammar/practice/useStudy';
import { prompts } from '../src/grammar/practice/model';

beforeEach(() => localStorage.clear());
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const search = (value: string) => {
  const box = screen.getByRole('textbox', { name: 'Search grammar' });
  fireEvent.change(box, { target: { value } });
  fireEvent.keyDown(box, { key: 'Enter' });
};

it('surfaces natural alternatives for everyday words, whole phrases and intent', () => {
  expect(lookup('very')[0].destination.id).toBe('usage/very');
  expect(lookup('deal with')[0].destination.id).toBe('usage/deal-with');
  expect(lookup('very unlikely').some((hit) => hit.destination.id === 'usage/very')).toBe(true);
  expect(lookup('indispensable')[0].destination).toMatchObject({
    id: 'usage/important',
    section: 'indispensable',
  });
  expect(lookup('off the record')[0].destination.id).toBe('usage/secret');
  expect(lookup('far–reaching')[0].destination.id).toBe('usage/big');
  expect(lookup('on the contrary').some((hit) => hit.destination.id === 'usage/contrast')).toBe(true);
  expect(lookup('highly unlikely')[0].destination.section).toBe('highly');
  expect(lookup('negotiate').some((hit) => hit.destination.id === 'usage/negotiation')).toBe(true);
});

it('shows a comparison, filters C2 idioms, returns from grammar and restores the exact expression', async () => {
  const reader = render(<GrammarReader onClose={() => {}} />);
  fireEvent.click(screen.getByRole('tab', { name: 'Words & patterns' }));
  const article = within(screen.getByRole('article', { name: 'Very' }));
  expect(article.getAllByText('very', { selector: 'em' })).toHaveLength(2);
  expect(article.getByText('highly', { selector: 'mark' })).toBeVisible();
  fireEvent.click(button('Compare wording'));
  expect(article.queryByText('very', { selector: 'em' })).toBeNull();
  fireEvent.click(button('Idioms'));
  fireEvent.click(button('C2'));
  const index = within(screen.getByRole('navigation', { name: 'Usage guides' }));
  expect(index.queryByRole('button', { name: /Uncertainty/ })).toBeNull();
  fireEvent.click(index.getByRole('button', { name: /Judgement and criticism/ }));
  search('deeply');
  expect(screen.getByRole('article').querySelector('h3')?.textContent).toBe('deeply');
  fireEvent.click(articleButton(/Comparative clauses and degree/));
  expect(await screen.findByRole('heading', { name: 'Comparative clauses and degree' })).toBeVisible();
  fireEvent.click(button('Back to previous topic'));
  expect(readPosition()).toMatchObject({ kind: 'usage', section: 'deeply' });
  reader.unmount();
  render(<GrammarReader onClose={() => {}} />);
  expect(screen.getByRole('article').querySelector('h3')?.textContent).toBe('deeply');
});

function articleButton(name: RegExp) {
  return within(screen.getByRole('article')).getByRole('button', { name });
}

it('finds saved topics and examples after switching views, with editing and removal', async () => {
  render(<GrammarReader onClose={() => {}} />);
  search('iron out');
  fireEvent.click(button('Save topic'));
  fireEvent.click(button('Write an example'));
  const example = 'We still have time to iron out the last few details.';
  fireEvent.change(screen.getByLabelText('Your own example'), { target: { value: example } });
  fireEvent.click(button('Save example'));
  fireEvent.click(screen.getByRole('tab', { name: 'Lessons' }));
  await screen.findByRole('heading', { name: 'Future perfect continuous' });
  fireEvent.click(button('My notes'));
  fireEvent.click(
    within(screen.getByRole('navigation', { name: 'Saved topics and examples' })).getByText(example),
  );
  expect(readStudy().examples['usage/deal-with']).toBe(example);
  fireEvent.click(button('Edit example'));
  fireEvent.click(button('Delete example'));
  fireEvent.click(button('Saved'));
  expect(readStudy()).toEqual({ saved: [], examples: {}, schedule: {} });
});

it('practises a transformation, explains the answer and retries without advancing early', async () => {
  const close = vi.fn();
  render(<GrammarReader lessonId="negative-inversion" onClose={close} />);
  fireEvent.click(await screen.findByRole('button', { name: 'Practise this lesson' }));
  const dialog = within(screen.getByRole('dialog', { name: 'Grammar practice' }));
  const answer = () => dialog.getByRole('textbox', { name: 'Complete the gap' });
  expect(answer()).toHaveFocus();
  expect(dialog.queryByText('have we seen')).toBeNull();
  fireEvent.change(answer(), { target: { value: 'we have seen' } });
  fireEvent.click(button('Check answer'));
  expect(dialog.getByRole('status')).toHaveTextContent('inversion');
  const review = readStudy().schedule['negative-inversion'];
  expect(review.step).toBe(0);
  fireEvent.click(button('See results'));
  fireEvent.click(button('Retry missed'));
  fireEvent.change(answer(), { target: { value: 'HAVE WE SEEN' } });
  fireEvent.click(button('Check answer'));
  expect(dialog.getByRole('status')).toHaveTextContent('Recalled');
  expect(readStudy().schedule['negative-inversion']).toEqual(review);
  fireEvent.keyDown(window, { key: 'Escape' });
  expect(close).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog', { name: 'Grammar practice' })).toBeNull();
  expect(screen.getByRole('dialog', { name: 'Grammar reference' })).not.toHaveAttribute('inert');
});

it('keeps due vocabulary apart from grammar and gives specific feedback on distractors', async () => {
  const id = 'usage/very/highly';
  localStorage.setItem(
    'fluenttube.grammar.study.v1',
    JSON.stringify({ schedule: { [id]: { due: 10, step: 1 } } }),
  );
  render(<GrammarReader onClose={() => {}} />);
  await screen.findByRole('heading', { name: 'Future perfect continuous' });
  expect(button('Practice')).toBeVisible();
  search('very');
  fireEvent.click(button(/Practice.*1 due/));
  fireEvent.click(button(/Review due/));
  const practice = within(screen.getByRole('dialog', { name: 'Vocabulary practice' }));
  expect(practice.getByText(/probable given the weather/)).toBeVisible();
  fireEvent.click(button('Show choices'));
  fireEvent.click(button('deeply'));
  expect(practice.getByRole('status')).toHaveTextContent('Deeply suggests');
  expect(practice.getByRole('status')).toHaveTextContent('Highly often');
  expect(readStudy().schedule[id].step).toBe(0);
  expect(Object.keys(readStudy().schedule)).toHaveLength(1);
});

it('keeps practice available when storage is blocked', async () => {
  const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error('denied');
  });
  try {
    render(<GrammarReader lessonId="negative-inversion" onClose={() => {}} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Practise this lesson' }));
    fireEvent.click(button('Hint'));
    fireEvent.click(button('Show choices'));
    fireEvent.click(button('have we seen'));
    const practice = within(screen.getByRole('dialog', { name: 'Grammar practice' }));
    expect(practice.getByText(/Storage unavailable/)).toBeVisible();
    expect(practice.getByText('Correct with help')).toBeVisible();
    expect(readStudy().schedule).toEqual({});
  } finally {
    blocked.mockRestore();
  }
});

it('highlights moved phrases without losing spaces, apostrophes or punctuation', () => {
  const first = 'Only the manager saw the draft.';
  const second = 'The manager saw only the draft.';
  const { container } = render(<CompareExamples first={first} second={second} highlight columns />);
  expect([...container.querySelectorAll('blockquote')].map((el) => el.textContent)).toEqual([first, second]);
  expect([...container.querySelectorAll('mark')].map((el) => el.textContent)).toEqual(['Only', 'only']);
  expect(prompts.every((p) => !!p.task && !!p.reason)).toBe(true);
});
