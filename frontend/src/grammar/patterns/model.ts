import {normalise} from '../model';

export const collections = {
  modals: {title:'Modal verbs', start:'must', source:'modality'},
  prepositions: {title:'Prepositions', start:'at', source:'prepositions-and-particles'},
  multi: {title:'Phrasal and multi-word verbs', start:'put-off', source:'phrasal-verbs-and-multi-word-verbs'},
  linking: {title:'Linking verbs', start:'look', source:'verbs-types'},
  connectors: {title:'Linking words', start:'although', source:'conjunctions'},
  complements: {title:'Verb patterns and complements', start:'remember', source:'verb-patterns-verb-infinitive-or-verb-ing'},
  dependent: {title:'Dependent prepositions', start:'apply', source:'prepositions-and-particles'},
  quantity: {title:'Determiners and quantifiers', start:'each', source:'determiners-the-my-some-this'},
} as const;
export type Collection = keyof typeof collections;
export const collectionGuide:Record<Collection,string> = {
  modals:'Start with a word or a meaning such as permission or deduction. Core modals take a bare verb. To express a past requirement, use “had to”.',
  prepositions:'Browse place, movement and time. “At the station” locates you. “At nine” places an event in time.',
  multi:'Choose a verb, an ending such as “up with”, or a meaning. Check where a pronoun goes in each use.',
  linking:'A linking verb connects a subject to its description or identity. In “the soup tastes sweet”, the adjective describes the soup.',
  connectors:'These words connect ideas. “Although” introduces a clause, “despite” introduces a noun phrase, and “however” can connect separate sentences.',
  complements:'Look at the words that follow the verb. “I remember locking it” recalls an event. “Remember to lock it” gives someone a task.',
  dependent:'Start with a verb, noun or adjective, or browse its preposition. You apply to an organisation and for an opportunity.',
  quantity:'Compare how words divide a set or express an amount. “A few seats” draws attention to the places available. “Few seats” stresses the shortage.',
};
export type Placement = 's'|'i'|'p'|'t'|'f'|'m';
export interface Sense {
  id:string; label:string; groups:string[]; form:string; definition:string;
  examples:[string,string]; note:string; lesson:string; visual?:string;
  related?:string[]; aliases?:string[]; placement?:Placement;
}
export interface Pattern {id:string; word:string; senses:Sense[]}
export interface PatternIndex {
  id:string; word:string; collection:Collection;
  senses:(Pick<Sense,'id'|'label'|'groups'|'aliases'|'placement'> & {exampleText:string})[];
}
export interface WordPosition {kind:'word'; id:string; section:string; offset:number}
export type Facet='Base verb'|'Ending'|'Meaning';
export function wordPosition(entry:PatternIndex,sense=entry.senses[0].id):WordPosition {
  return {kind:'word',id:entry.id,section:sense,offset:0};
}
export function facetValues(entry:PatternIndex,facet:Facet) {
  const [base,...ending]=entry.word.split(' ');
  if(facet==='Base verb') return [base];
  if(facet==='Ending') return [...new Set([ending.join(' '),...ending])];
  return [...new Set(entry.senses.flatMap(s=>s.groups))];
}
const irregular:Record<string,string[]> = {
  be:['am','is','are','was','were','been','being'],have:['has','had','having'],get:['gets','got','getting','gotten'],
  break:['breaks','broke','broken','breaking'],bring:['brings','brought','bringing'],catch:['catches','caught','catching'],
  come:['comes','came','coming'],cut:['cuts','cutting'],do:['does','did','done','doing'],draw:['draws','drew','drawn','drawing'],
  drink:['drinks','drank','drunk','drinking'],fall:['falls','fell','fallen','falling'],feel:['feels','felt','feeling'],
  find:['finds','found','finding'],give:['gives','gave','given','giving'],go:['goes','went','gone','going'],
  grow:['grows','grew','grown','growing'],hang:['hangs','hung','hanging'],hold:['holds','held','holding'],
  keep:['keeps','kept','keeping'],lay:['lays','laid','laying'],leave:['leaves','left','leaving'],let:['lets','letting'],
  make:['makes','made','making'],mean:['means','meant','meaning'],pay:['pays','paid','paying'],put:['puts','putting'],
  run:['runs','ran','running'],set:['sets','setting'],shut:['shuts','shutting'],speak:['speaks','spoke','spoken','speaking'],
  stand:['stands','stood','standing'],take:['takes','took','taken','taking'],throw:['throws','threw','thrown','throwing'],
  write:['writes','wrote','written','writing'],die:['dies','died','dying'],
};
function verbForms(base:string) {
  if(irregular[base]) return [base,...irregular[base]];
  const y=/[^aeiou]y$/.test(base);
  const stem=['drop','step','stop'].includes(base)?base+base.slice(-1):base;
  return [base, y?base.slice(0,-1)+'ies':base+(/(sh|ch|s|x|z)$/.test(base)?'es':'s'),
    y?base.slice(0,-1)+'ied':stem+(base.endsWith('e')?'d':'ed'),(base.endsWith('e')?base.slice(0,-1):stem)+'ing'];
}
export interface WordHit {entry:PatternIndex; section:string; score:number}
export function lookupWords(entries:PatternIndex[],input:string):WordHit[] {
  const q=normalise(input);
  if(!q) return [];
  const parts=q.split(' ');
  const phrase=parts.length>1 ? ' '+q+' ' : undefined;
  const hits:WordHit[]=[];
  for(const entry of entries){
    const word=normalise(entry.word);
    const [base,...tail]=word.split(' ');
    const inflected=verbForms(base).includes(parts[0]);
    let best:WordHit|undefined;
    for(const sense of entry.senses){
      const aliases=(sense.aliases??[]).map(normalise);
      const separated=entry.collection==='multi' && ['s','m'].includes(sense.placement??'') && inflected
        && /^(it|them|her|him|us|me|you)$/.test(parts[1]??'') && parts.slice(2).join(' ')===tail.join(' ');
      let score=0;
      if(word===q || aliases.includes(q)) score=100;
      else if(separated) score=phrase && sense.exampleText.includes(phrase)?100:95;
      else if(inflected && parts.slice(1).join(' ')===tail.join(' ') && (entry.collection==='multi'||entry.collection==='linking')) score=90;
      else if(phrase && sense.exampleText.includes(phrase)) score=65;
      else if(word.startsWith(q+' ') || (q.length>2 && word.startsWith(q))) score=55;
      else if([sense.label,...sense.groups].some(t=>normalise(t)===q)) score=50;
      else if(word.split(' ').includes(q) || [sense.label,...sense.groups,...aliases].some(t=>(' '+normalise(t)+' ').includes(' '+q+' '))) score=35;
      if(score && (!best || score>best.score)) best={entry,section:sense.id,score};
    }
    if(best)hits.push(best);
  }
  return hits.sort((a,b)=>b.score-a.score || a.entry.word.localeCompare(b.entry.word,'en'));
}
