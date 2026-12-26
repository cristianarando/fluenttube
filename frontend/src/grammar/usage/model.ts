import { normalise } from '../model';
import content from './content.json';

export const guides = content;
export type Guide = (typeof guides)[number];
export const groups = [...new Set(guides.map((g) => g.group))];
export const guideById = new Map(guides.map((g) => ['usage/' + g.id, g]));
export interface UsagePosition {
  kind: 'usage';
  id: string;
  section: string;
  offset: number;
}

export function usagePosition(guide: Guide, phrase = ''): UsagePosition {
  return { kind: 'usage', id: 'usage/' + guide.id, section: phrase, offset: 0 };
}

export const byPhrase = new Map(
  guides.flatMap((g) => g.options.map((o) => [normalise(o.phrase), g] as const)),
);

const index = guides.map((guide) => ({
  guide,
  title: normalise(guide.title),
  group: normalise(guide.group),
  topics: normalise([guide.focus, guide.keywords, guide.level].join(' ')),
  choices: guide.options.map((option) => ({
    option,
    key: normalise(option.phrase),
    context: normalise(
      [option.register, option.when, option.example, option.plain, option.practice].join(' '),
    ),
  })),
}));

export function findGuides(input: string) {
  const q = normalise(input);
  if (!q) return [];
  const contains = (s: string) => (q.length < 4 ? (' ' + s + ' ').includes(' ' + q + ' ') : s.includes(q));
  return index.flatMap(({ guide, title, group, topics, choices }) => {
    const exact = choices.find((o) => o.key === q);
    const phrase = exact ?? choices.find((o) => contains(o.key));
    const match = phrase ?? choices.find((o) => contains(o.context));
    const titleMatch = title === q || normalise(guide.id) === q;
    let score = 0;
    if (titleMatch) score = 101;
    else if (exact) score = 99;
    else if (contains(title) || group === q) score = 77;
    else if (phrase) score = 60;
    else if (contains(group) || contains(topics)) score = 48;
    else if (match) score = 22;
    if (!score) return [];
    const focus = !titleMatch && (phrase || score === 22) ? match?.option.phrase : undefined;
    return [
      {
        title: focus ?? guide.title,
        detail: [guide.group, focus ? guide.title : guide.focus, guide.level].join(' · '),
        destination: usagePosition(guide, focus),
        score,
      },
    ];
  });
}
