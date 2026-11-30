import {fireEvent,render,screen,waitFor,within} from '@testing-library/react';
import {beforeEach,expect,it,vi} from 'vitest';
import entries from 'virtual:grammar-index';
import GrammarReader from '../src/grammar/GrammarReader';
import {glossary} from '../src/grammar/glossary';
import {families,initial,levels,search,sections,type Lesson} from '../src/grammar/model';

const books=import.meta.glob<Lesson[]>('../src/grammar/content/*.json',{eager:true,import:'default'});
const lessons=Object.values(books).flat();
beforeEach(()=>localStorage.clear());

it('indexes six complete volumes and resolves every authored cross-reference and glossary destination',()=>{
  expect(levels.map(level=>entries.filter(e=>e.level===level).length)).toEqual([12,14,16,20,20,18]);
  const ids=new Set(lessons.map(l=>l.id));
  expect(ids.size).toBe(100);
  expect(entries.map(e=>e.id).sort()).toEqual([...ids].sort());
  for(const lesson of lessons){
    expect(families[lesson.family]).toBeTruthy();
    expect(lesson.intro.length).toBeGreaterThan(70);
    expect(lesson.pairs).toHaveLength(3);
    expect(new Set(lesson.pairs.flatMap(p=>[p.first,p.second])).size).toBe(6);
    expect(lesson.pairs.every(p=>p.comment.length>30)).toBe(true);
    expect(lesson.diagram.steps.length).toBeGreaterThanOrEqual(2);
    expect(lesson.source?.url).toMatch(/^https:\/\//);
    for(const match of JSON.stringify(lesson).matchAll(/\[\[([\w-]+)#([\w-]+)~([^\]]+)\]\]/g)){
      expect(ids.has(match[1]),lesson.id+' → '+match[1]).toBe(true);
      expect(Object.keys(sections)).toContain(match[2]);
    }
  }
  for (const term of glossary) {expect(ids.has(term.id)).toBe(true);expect(sections[term.section]).toBeTruthy();}
});

it('searches across levels by title, formula, example and alternate terminology',()=>{
  expect(search(entries,'will have been')[0].id).toBe(initial.id);
  expect(search(entries,'they had completeD only the west span').some(e=>e.id==='passage-time')).toBe(true);
  expect(search(entries,'state verb')[0].id).toBe('stative-dynamic');
  expect(search(entries,'progressive').length).toBeGreaterThan(1);
});

it('opens a related section, returns to its source and restores the current lesson on reopening',async()=>{
  const renderReader=()=>render(<GrammarReader onClose={()=>{}}/>);
  const page=renderReader();
  expect(await screen.findByRole('heading',{name:'Future perfect continuous'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'stative and dynamic meanings'}));
  expect(await screen.findByRole('heading',{name:'Stative and dynamic meanings'})).toBeVisible();
  expect(JSON.parse(localStorage.getItem('fluenttube.grammar.position.v1')!).section).toBe('comparison');
  fireEvent.click(screen.getByRole('button',{name:'Back to previous topic'}));
  expect(await screen.findByRole('heading',{name:'Future perfect continuous'})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'A1'}));
  const nav=within(screen.getByRole('navigation',{name:'Topics'}));
  fireEvent.click(nav.getByRole('button',{name:/Articles and reference/}));
  expect(await screen.findByRole('heading',{name:'Articles and reference'})).toBeVisible();
  page.unmount();renderReader();
  expect(await screen.findByRole('heading',{name:'Articles and reference'})).toBeVisible();
});

it('lets a learner look up a construction from another level, browse a family or open a glossary definition',async()=>{
  localStorage.setItem('fluenttube.grammar.position.v1','{"id":"old-edition"}');
  const close=vi.fn();
  render(<GrammarReader onClose={close}/>);
  const searchbox=screen.getByRole('textbox',{name:'Search grammar'});
  expect(searchbox).toHaveFocus();
  fireEvent.click(screen.getByRole('button',{name:'C2'}));
  fireEvent.change(searchbox,{target:{value:'will have been'}});
  expect(within(screen.getByRole('navigation',{name:'Search results'})).getAllByRole('button')[0]).toHaveTextContent('Future perfect continuous');
  fireEvent.click(screen.getByRole('button',{name:'Clear search'}));
  fireEvent.click(screen.getByRole('button',{name:'Family'}));
  fireEvent.click(screen.getByRole('button',{name:'Modality and conditions'}));
  expect(within(screen.getByRole('navigation',{name:'Topics'})).getByRole('button',{name:/Mixed conditionals/})).toBeVisible();
  fireEvent.click(screen.getByRole('button',{name:'A–Z'}));
  fireEvent.click(screen.getByRole('button',{name:/^Cleft sentence/}));
  await waitFor(()=>expect(screen.getByRole('heading',{name:'It-clefts and pseudo-clefts'})).toBeVisible());
  fireEvent.keyDown(window,{key:'Escape'});expect(close).toHaveBeenCalledOnce();
});
