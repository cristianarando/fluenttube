import lessons from 'virtual:grammar-index';
import words from 'virtual:grammar-pattern-index';
import {findGuides, guideById, type UsagePosition} from './usage/model';
import {glossary} from './glossary';
import {initial, normalise, search, sections, type Position} from './model';
import {collections, facetValues, lookupWords, wordPosition, type Collection, type Facet, type WordPosition} from './patterns/model';

export type Destination = Position | WordPosition | UsagePosition;
export const lessonById = new Map(lessons.map(item => [item.id, item]));
export const wordById = new Map(words.map(item => [item.id, item]));
export const isUsage = (pos:Destination):pos is UsagePosition => 'kind' in pos && pos.kind === 'usage';
export const isWord = (pos:Destination):pos is WordPosition => 'kind' in pos && pos.kind === 'word';
export const collectionKeys = Object.keys(collections) as Collection[];
export const collectionStart = (key:Collection) => wordPosition(wordById.get(key + '/' + collections[key].start)!);
export function wordTarget(target:string) {
  const [id,sense]=target.split('#');
  return wordPosition(wordById.get(id)!,sense);
}
export const lessonWords:Record<string,string[]> = {
  obligation:['modals/must','modals/have-to','modals/need'],
  'past-modals':['modals/must#past-deduction','modals/could#past-possibility-or-opportunity','modals/should#retrospective-judgement'],
  'past-habits':['modals/would#past-habit','modals/used-to'],
  'past-necessity':['modals/need#unnecessary-past-action','modals/have-to#no-obligation'],
  prepositions:['prepositions/at','prepositions/onto','prepositions/through'],
  'time-boundaries':['prepositions/by#latest-acceptable-time','prepositions/until','prepositions/since','prepositions/in-time'],
  'dependent-prepositions':['multi/put-off','multi/look-after','multi/put-up-with','dependent/apply'],
  'stative-dynamic':['linking/look','linking/feel','linking/become'],
  'verb-complements':['complements/remember','complements/stop'],
  'complement-change':['complements/remember','complements/try','complements/regret'],
  concession:['connectors/although','connectors/despite','connectors/however'],
  'quantifier-scope':['quantity/each','quantity/either','quantity/neither','quantity/not-all'],
  quantity:['quantity/few','quantity/a-few','quantity/little','quantity/a-little'],
};
export const terms = glossary.map(term => ({...term, entry:lessonById.get(term.id)!}))
  .sort((a,b) => a.term.localeCompare(b.term,'en'));
const searchable = lessons.map(item => ({...item, aliases:[...item.aliases,...terms.filter(t=>t.id===item.id).map(t=>t.term)]}));
const storageKey = 'fluenttube.grammar.position.v1';

export function readPosition():Destination {
  try {
    const pos=JSON.parse(localStorage.getItem(storageKey) ?? 'null');
    if (pos && Number.isFinite(pos.offset) && pos.offset >= 0) {
      if (pos.kind === 'usage') {
        const guide=guideById.get(pos.id);
        if(guide && (pos.section==='' || guide.options.some(o=>o.phrase===pos.section))) return pos;
      }
      if (pos.kind === 'word' && wordById.get(pos.id)?.senses.some(s=>s.id===pos.section)) return pos;
      if (!pos.kind && lessonById.has(pos.id) && Object.keys(sections).includes(pos.section)) return pos;
    }
  } catch { /* A private window can still use the reader. */ }
  return initial;
}
export function savePosition(pos:Destination) {
  try { localStorage.setItem(storageKey,JSON.stringify(pos)); } catch { /* Storage is optional. */ }
}
export interface BrowseFilter {facet:Facet|'Words'|'Preposition'; value:string}
export interface Result {title:string; detail:string; destination:Destination; score:number; filter?:BrowseFilter}
const collectionTerms:Record<Collection,string[]> = {
  modals:['modals','modality'],prepositions:['preposition','prepositions of place','prepositions of time','prepositions of movement'],
  multi:['phrasal verbs','multi word verbs'],linking:['linking verb','copular verbs'],
  connectors:['linking word','connectors','discourse markers'],complements:['complements','verb patterns'],
  dependent:['dependent preposition'],quantity:['quantifiers','determiners'],
};
const multi = words.filter(w=>w.collection==='multi');
export function lookup(input:string):Result[] {
  const q=normalise(input);
  if (!q) return [];
  const hits:Result[] = lookupWords(words,q).map(({entry,section,score})=>({
    title:entry.word, detail:collections[entry.collection].title+' · '+entry.senses.find(s=>s.id===section)!.label,
    destination:wordPosition(entry,section), score,
  }));
  hits.push(...findGuides(q));
  for (const key of collectionKeys) {
    if ([collections[key].title,...collectionTerms[key]].some(t=>normalise(t)===q)) {
      const group = key==='prepositions' && q.startsWith('prepositions of ') ? q.slice('prepositions of '.length) : '';
      const first = group==='time' ? wordTarget('prepositions/at#clock-point-and-occasion') : group==='movement' ? wordTarget('prepositions/onto') : collectionStart(key);
      const filter:BrowseFilter|undefined = group ? {facet:'Meaning',value:group[0].toUpperCase()+group.slice(1)} : undefined;
      hits.push({title:collections[key].title,detail:'Collection',destination:first,score:98,filter});
    }
  }
  for (const facet of ['Base verb','Ending','Meaning'] as const) {
    const first=multi.find(w=>facetValues(w,facet).some(v=>normalise(v)===q));
    if(first){
      const value=facetValues(first,facet).find(v=>normalise(v)===q)!;
      const sense=facet==='Meaning'?first.senses.find(s=>s.groups.includes(value)):undefined;
      hits.push({title:value,detail:'Multi-word verbs · '+facet,destination:wordPosition(first,sense?.id),filter:{facet,value},score:82});
    }
  }
  for (const entry of search(searchable,q)) {
    const exact = normalise(entry.title)===q || entry.aliases.some(a=>normalise(a)===q);
    hits.push({title:entry.title,detail:entry.level,destination:{id:entry.id,section:'form',offset:0},score:exact?94:30});
  }
  return hits.sort((a,b)=>b.score-a.score);
}
