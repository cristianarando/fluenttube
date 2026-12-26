import { afterEach, expect, it } from 'vitest';
import lessons from 'virtual:grammar-index';
import { findGuides, groups, guides, byPhrase } from '../src/grammar/usage/model';
import { duePrompts, matches, mixed, nextReview, prompts, splitGap } from '../src/grammar/practice/model';
import { readStudy } from '../src/grammar/practice/useStudy';

afterEach(() => localStorage.clear());

it('covers every advanced lesson and each distinct expression in a new context', () => {
  const advanced = lessons.filter((l) => ['B2', 'C1', 'C2'].includes(l.level)).map((l) => l.id);
  expect(
    prompts
      .filter((p) => p.track === 'Grammar' && p.id === p.topic)
      .map((p) => p.topic)
      .sort(),
  ).toEqual(advanced.sort());
  expect(advanced).toHaveLength(66);
  expect(groups).toHaveLength(6);
  expect(guides).toHaveLength(48);
  expect(byPhrase.size).toBe(144);
  expect(prompts).toHaveLength(258);
  expect(prompts.filter((p) => p.id.startsWith('apply/'))).toHaveLength(guides.length);
  expect(new Set(prompts.map((p) => p.id)).size).toBe(prompts.length);
  for (const g of guides) {
    expect(advanced).toContain(g.lesson);
    expect(['B2', 'C1', 'C2']).toContain(g.level);
    expect(g.options).toHaveLength(3);
    for (const o of g.options) {
      for (const s of [o.example, o.practice]) expect(splitGap(s).answer.toLowerCase()).toBe(o.phrase);
      expect(o.example).not.toEqual(o.practice);
      expect(splitGap(o.plain).answer.length).toBeGreaterThan(0);
      expect(o.plain).not.toEqual(o.example);
      expect(o.note.length).toBeGreaterThan(30);
      expect(findGuides(o.phrase).some((hit) => hit.destination.id === 'usage/' + g.id)).toBe(true);
    }
  }
  for (const p of prompts) {
    expect(p.sentence).toMatch(/^[^[\]]*\[[^[\]]+\][^[\]]*$/);
    expect(
      p.choices.filter((c) => matches(p, c)),
      p.id,
    ).toHaveLength(1);
    expect(matches(p, '')).toBe(false);
  }
});

it('accepts variants while preserving meaningful punctuation and negation', () => {
  const need = prompts.find((p) => p.id === 'past-necessity')!;
  expect(matches(need, " NEEDN'T   have paid. ")).toBe(true);
  expect(matches(need, 'need not have paid')).toBe(true);
  expect(matches(need, 'need have paid')).toBe(false);
  const linking = prompts.find((p) => p.id === 'boundaries')!;
  expect(matches(linking, ';however,')).toBe(true);
  expect(matches(linking, ', however,')).toBe(false);
});

it('prioritises due prompts without rewarding repeated guesses or early retakes', () => {
  const day = 86_400_000;
  const first = nextReview(undefined, 'recall', 0);
  expect(first).toEqual({ due: day, step: 1 });
  expect(nextReview(first, 'recall', 1)).toEqual(first);
  expect(nextReview(first, 'recall', day)).toEqual({ due: 4 * day, step: 2 });
  expect(nextReview(first, 'supported', day)).toEqual({ due: 2 * day, step: 1 });
  const missed = nextReview(first, 'missed', 100);
  expect(missed).toEqual({ due: 600100, step: 0 });
  expect(nextReview(missed, 'recall', 101)).toEqual(missed);
  const schedule = { [prompts[0].id]: first, [prompts[1].id]: missed };
  expect(duePrompts(prompts, schedule, 0)).toEqual([]);
  expect(duePrompts(prompts, schedule, day)).toEqual([prompts[1], prompts[0]]);
  const set = mixed(prompts, schedule, day);
  expect(set[0]).toEqual(prompts[1]);
  expect(new Set(set.map((p) => p.topic)).size).toBe(6);
});

it('discards unknown topics and invalid review data without losing valid notes', () => {
  localStorage.setItem(
    'fluenttube.grammar.study.v1',
    JSON.stringify({
      saved: ['bad', 'usage/very', 'usage/very'],
      examples: { 'usage/very': 'My example', bad: 5 },
      schedule: { [prompts[0].id]: { step: 10, due: 1 }, bad: { step: 1, due: 1 } },
    }),
  );
  expect(readStudy()).toEqual({
    saved: ['usage/very'],
    examples: { 'usage/very': 'My example' },
    schedule: {},
  });
});
