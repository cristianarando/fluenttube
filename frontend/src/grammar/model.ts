export const levels = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export type Level = typeof levels[number];
export const families = {
  Time: 'Time and aspect', Verbs: 'Verbs and their patterns', Nouns: 'Nouns and determiners',
  Clauses: 'Clause structure', Modifiers: 'Description and comparison',
  Modality: 'Modality and conditions', Discourse: 'Information and emphasis',
};
export interface Lesson {
  id: string;
  title: string;
  family: keyof typeof families;
  aliases: string[];
  intro: string;
  form: string;
  pairs: {first: string; second: string; comment: string}[];
  detail: string;
  diagram: {steps: string[]; caption: string};
  checks?: {prompt:string; options:[string,string]; answer:0|1; reason:string}[];
  notes?: string[];
  source?: {title: string; url: string};
}
export interface Entry extends Pick<Lesson, 'id'|'title'|'family'|'aliases'> {
  level: Level;
  hasChecks: boolean;
  form: string;
  examples: string;
}
export const sections = {form:'Meaning and form', comparison:'Compare the choices', context:'In context', memory:'Memory cue'};
export type Section = keyof typeof sections;
export interface Position {id: string; section: Section; offset: number}
export const initial: Position = {id:'future-perfect-continuous', section:'form', offset:0};

export function normalise(s: string) {
  return s.toLowerCase().replace(/[’‘]/g,"'").replace(/[-‑–]/g,' ').replace(/[^a-z0-9' ]+/g,' ').replace(/\s+/g,' ').trim();
}
export function search(entries: Entry[], input: string) {
  const query=normalise(input);
  if (!query) return entries;
  const rank=(e: Entry) => {
    const title=normalise(e.title), aliases=e.aliases.map(normalise);
    const matches=(value:string)=>query.length<=3 ? (' '+value+' ').includes(' '+query+' ') : value.includes(query);
    if (title===query) return 6;
    if (aliases.includes(query)) return 5;
    if (matches(title)) return 4;
    if (aliases.some(matches) || matches(normalise(e.form))) return 3;
    if (matches(normalise(e.examples))) return 2;
    const words=[title,...aliases, normalise(families[e.family])].join(' ');
    return query.split(' ').every(s=>s.length<=3?words.split(' ').includes(s):words.includes(s)) ? 1 : 0;
  };
  return entries.map(entry=>({entry,rank:rank(entry)})).filter(x=>x.rank>0)
    .sort((a,b)=>b.rank-a.rank).map(x=>x.entry);
}
