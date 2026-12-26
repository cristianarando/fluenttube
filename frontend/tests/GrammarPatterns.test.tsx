import {fireEvent, render, screen, within} from '@testing-library/react';
import {beforeEach, describe, expect, it} from 'vitest';
import words from 'virtual:grammar-pattern-index';
import GrammarReader from '../src/grammar/GrammarReader';
import {collectionKeys, collectionStart, lessonById, lessonWords, lookup, readPosition, wordById, wordTarget} from '../src/grammar/navigation';
import {collections, facetValues, type Pattern} from '../src/grammar/patterns/model';

const books=import.meta.glob<Pattern[]>('../src/grammar/patterns/content/*.json',{eager:true,import:'default'});
const storageKey='fluenttube.grammar.position.v1';
beforeEach(()=>localStorage.clear());

it('indexes complete entries, distinct senses, and valid destinations in all eight collections',()=>{
  expect(collectionKeys).toHaveLength(8);
  expect(new Set(words.map(w=>w.id)).size).toBe(words.length);
  for(const collection of collectionKeys){
    const book=books['../src/grammar/patterns/content/'+collection+'.json'];
    expect(collectionStart(collection).id).toBe(collection+'/'+collections[collection].start);
    expect(new Set(book.map(e=>e.word)).size).toBe(book.length);
    for(const entry of book){
      const indexed=wordById.get(collection+'/'+entry.id)!;
      expect(indexed.word).toBe(entry.word);
      expect(indexed.senses.map(s=>s.id)).toEqual(entry.senses.map(s=>s.id));
      expect(new Set(indexed.senses.map(s=>s.id)).size).toBe(entry.senses.length);
      for(const sense of entry.senses){
        expect(sense.form).toBeTruthy();expect(sense.definition).toBeTruthy();expect(sense.note).toBeTruthy();
        expect(sense.groups.length).toBeGreaterThan(0);
        expect(sense.examples).toHaveLength(2);
        expect(new Set(sense.examples).size).toBe(2);
        expect(lessonById.has(sense.lesson),sense.lesson).toBe(true);
        if(collection==='multi') expect(['s','i','p','t','m','f']).toContain(sense.placement);
        for(const target of sense.related??[]){
          const [id,section]=target.split('#');const other=wordById.get(id);
          expect(other,target).toBeDefined();
          if(section) expect(other!.senses.map(s=>s.id),target).toContain(section);
        }
      }
    }
  }
  expect(words.filter(e=>e.collection==='multi')).toHaveLength(200);
  for (const [id,targets] of Object.entries(lessonWords)) {
    expect(lessonById.has(id)).toBe(true);
    for(const target of targets){
      const pos=wordTarget(target);
      expect(wordById.get(pos.id)!.senses.some(s=>s.id===pos.section),target).toBe(true);
    }
  }
  expect(facetValues(wordById.get('multi/put-up-with')!,'Ending')).toEqual(expect.arrayContaining(['up with','with']));
});
describe('unified lookup',()=>{
  it.each([
    ['at','prepositions/at','meeting-point'],
    ['must have','modals/must','past-deduction'],
    ['could have rung','modals/could','past-possibility-or-opportunity'],
    ['I remembered to lock the gate','complements/remember','remembering-a-task'],
    ['remember locking the gate','complements/remember','recollecting-an-event'],
    ['apply for','dependent/apply','recipient-and-opportunity'],
    ['looks like rust','linking/look','resemblance-or-apparent-situation'],
    ['can’t have','modals/can','ruling-out-an-explanation'],
    ['Feelings and relationships','multi/put-off','discouraging'],
    ['mustn’t','modals/must','prohibition'],
    ['put it off','multi/put-off','postponing'],
    ['put me off','multi/put-off','discouraging'],
    ['took it off','multi/take-off',undefined],
    ['running out of','multi/run-out-of',undefined],
    ['linking verbs','linking/look',undefined],
    ['linking words','connectors/although',undefined],
    ['will have been','future-perfect-continuous','form'],
  ])('ranks %s at its intended destination',(query,id,section)=>{
    const top=lookup(query!)[0];
    expect(top.destination.id).toBe(id);
    if(section) expect(top.destination.section).toBe(section);
  });
  it('returns the linking verb and an explorable multi-word family for look',()=>{
    const hits=lookup('look');
    expect(hits[0].destination.id).toBe('linking/look');
    expect(hits.some(hit=>hit.filter?.facet==='Base verb' && hit.filter.value==='look')).toBe(true);
  });
  it('links the time-boundaries lesson to the deadline sense of by',()=>{
    expect(lessonWords['time-boundaries'].map(wordTarget)).toContainEqual(expect.objectContaining({
      id:'prepositions/by',section:'latest-acceptable-time',
    }));
  });
});
function searchFor(value:string){
  const box=screen.getByRole('textbox',{name:'Search grammar'});
  fireEvent.change(box,{target:{value}});
  fireEvent.keyDown(box,{key:'Enter'});
}
it('restores a specific sense on Back and after closing, retaining compatibility with lesson bookmarks',async()=>{
  localStorage.setItem(storageKey,JSON.stringify({id:'past-modals',section:'comparison',offset:12}));
  expect(readPosition().offset).toBe(12);
  const reader=render(<GrammarReader onClose={()=>{}}/>);
  searchFor('must have');
  expect(await screen.findByRole('heading',{name:'Past deduction'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Deduction and criticism about the past'}));
  expect(await screen.findByRole('heading',{name:'Deduction and criticism about the past'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Back to previous topic'}));
  expect(await screen.findByRole('heading',{name:'Past deduction'})).toBeVisible();
  reader.unmount();render(<GrammarReader onClose={()=>{}}/>);
  expect(await screen.findByRole('heading',{name:'Past deduction'})).toBeVisible();
});
it('opens a spatial contrast and follows its companion reading',async()=>{
  render(<GrammarReader onClose={()=>{}}/>);searchFor('at');
  const figure=await screen.findByRole('figure',{name:'Compare the two uses'});
  expect(within(figure).getByText('in the station')).toBeVisible();
  fireEvent.click(within(screen.getByRole('article')).getByRole('button',{name:'in'}));
  expect(await screen.findByRole('heading',{name:'Inside a boundary'})).toBeVisible();
});
it('offers each matching use when browsing a word by meaning',async()=>{
  render(<GrammarReader onClose={()=>{}}/>);
  fireEvent.click(screen.getByRole('tab',{name:'Words & patterns'}));
  fireEvent.click(screen.getByRole('button',{name:'Pattern index'}));
  fireEvent.click(screen.getByRole('button',{name:'Meaning'}));
  fireEvent.click(within(screen.getByRole('navigation',{name:'Groups'})).getByRole('button',{name:/^Deduction/}));
  const index=within(screen.getByRole('navigation',{name:'Words'}));
  expect(index.getByRole('button',{name:/^must Present deduction/})).toBeVisible();
  fireEvent.click(index.getByRole('button',{name:/^must Past deduction/}));
  expect(await screen.findByRole('heading',{name:'Past deduction'})).toBeVisible();
});
it('opens the time uses of prepositions directly, including the time sense of a mixed entry',async()=>{
  render(<GrammarReader onClose={()=>{}}/>);
  searchFor('prepositions of time');
  expect(await screen.findByRole('heading',{name:'Clock point and occasion'})).toBeVisible();
  const words=within(screen.getByRole('navigation',{name:'Words'}));
  expect(words.queryByRole('button',{name:/^onto/})).toBeNull();
  fireEvent.click(words.getByRole('button',{name:/^on Day or date/}));
  expect(await screen.findByRole('heading',{name:'Day or date'})).toBeVisible();
});
it('browses endings, semantic groups and dependent prepositions',async()=>{
  render(<GrammarReader onClose={()=>{}}/>);searchFor('off');
  const nav=(name:string)=>within(screen.getByRole('navigation',{name}));
  expect(nav('Words').getByRole('button',{name:/^put off/})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'Meaning'}));
  fireEvent.click(nav('Groups').getByRole('button',{name:/^Feelings and relationships/}));
  fireEvent.click(nav('Words').getByRole('button',{name:/^put off/}));
  expect(await screen.findByRole('heading',{name:'Discouraging'})).toBeVisible();
  searchFor('off');
  expect(screen.getByRole('button',{name:'Ending'})).toHaveAttribute('aria-pressed','true');
  expect(nav('Words').getByRole('button',{name:/^call off/})).toBeVisible();
  searchFor('dependent prepositions');
  fireEvent.click(screen.getByRole('button',{name:'Preposition'}));
  fireEvent.click(nav('Groups').getByRole('button',{name:/^for /}));
  expect(nav('Words').getByRole('button',{name:'apply'})).toBeVisible();
  expect(nav('Words').getByRole('button',{name:'responsible'})).toBeVisible();
});
