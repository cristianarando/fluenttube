import lessons from 'virtual:grammar-index';
import { guides, usagePosition } from '../usage/model';
import drills from './transformations.json';

export type Track = 'Grammar' | 'Vocabulary';
export interface Prompt {
  id: string;
  topic: string;
  track: Track;
  level: string;
  category: string;
  task: string;
  sentence: string;
  reason: string;
  choices: string[];
  variants: string[];
}

// A single marked span is shared by the exercise, answer key and feedback.
export function splitGap(sentence: string) {
  const [before, answer, after] = sentence.split(/[\[\]]/);
  return { before, answer, after };
}

function transformation(id: string, topic: string, d: (typeof drills)[keyof typeof drills]): Prompt {
  const lesson = lessons.find((l) => l.id === topic)!;
  return {
    id,
    topic,
    track: 'Grammar',
    level: lesson.level,
    category: lesson.title,
    ...d,
    choices: [splitGap(d.sentence).answer, d.foil],
  };
}
const grammar = Object.entries(drills).map(([id, d]) => transformation(id, id, d));
const applications = guides.map((g) => transformation('apply/' + g.id, g.lesson, g.application));
const spellingVariants: Record<string, string[]> = {
  'a grey area': ['a gray area'],
  'do someone a favour': ['do someone a favor'],
  'go round in circles': ['go around in circles'],
  'reach a consensus': ['reach consensus'],
  'provided that': ['provided'],
  'insofar as': ['in so far as'],
};
const vocabulary: Prompt[] = guides.flatMap((guide) =>
  guide.options.map((option) => ({
    id: usagePosition(guide).id + '/' + option.phrase,
    topic: usagePosition(guide).id,
    track: 'Vocabulary' as const,
    level: guide.level,
    category: guide.group,
    task: option.register + ' · ' + option.when,
    sentence: option.practice,
    reason: option.note,
    choices: guide.options.map((o) => o.phrase),
    variants: spellingVariants[option.phrase] ?? [],
  })),
);

export const prompts = [...grammar, ...applications, ...vocabulary];

function canonical(text: string) {
  return text
    .toLowerCase()
    .trim()
    .replace(/[’‘]/g, "'")
    .replace(/[‑–]/g, '-')
    .replace(/\s+/g, ' ')
    .replace(/\s*([,;])\s*/g, '$1')
    .replace(/[.!?]+$/, '');
}

export function matches(prompt: Prompt, input: string) {
  const candidate = canonical(input);
  return [splitGap(prompt.sentence).answer, ...prompt.variants].some((a) => canonical(a) === candidate);
}

export function shuffled<T>(items: T[]) {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export interface Review {
  due: number;
  step: number;
}
export type Schedule = Record<string, Review>;
export type Outcome = 'recall' | 'supported' | 'missed';
const days = [1, 3, 7, 14, 30];
export function nextReview(previous: Review | undefined, outcome: Outcome, now: number): Review {
  if (outcome === 'missed') return { step: 0, due: now + 10 * 60_000 };
  // Repeating a question early never pushes the next review further away.
  if (previous && previous.due > now) return previous;
  const step = outcome === 'supported' ? 1 : Math.min(days.length, (previous?.step ?? 0) + 1);
  return { step, due: now + days[step - 1] * 86_400_000 };
}

export function duePrompts(pool: Prompt[], schedule: Schedule, now: number) {
  return pool
    .filter((p) => schedule[p.id]?.due <= now)
    .sort((a, b) => schedule[a.id].due - schedule[b.id].due);
}

export function mixed(pool: Prompt[], schedule: Schedule, now: number) {
  // Prefer overdue work and unseen examples, interleaving vocabulary topics.
  const due = duePrompts(pool, schedule, now);
  const candidates = shuffled(pool)
    .filter((p) => !schedule[p.id] || schedule[p.id].due > now)
    .sort((a, b) => Number(!!schedule[a.id]) - Number(!!schedule[b.id]));
  const seen = new Set<string>();
  const unique: Prompt[] = [],
    extra: Prompt[] = [];
  for (const card of [...due, ...candidates]) {
    (seen.has(card.topic) ? extra : unique).push(card);
    seen.add(card.topic);
  }
  return [...unique, ...extra].slice(0, 6);
}
