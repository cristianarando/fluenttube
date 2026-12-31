import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import catalog from '../../backend/app/content/phonetics.json';
import { ArticulationLesson } from '../src/components/ArticulationLesson';
import type { Diagram } from '../src/components/ArticulationPlate';
import { isolatedSteps, poseAt, rest, soundInventory, wordSteps } from '../src/components/articulationMotion';

const lessons=catalog.lessons as {word:string;ipa:string;diagram:Diagram}[];
const inventory=soundInventory(lessons);

it('animates the entire example of every atlas lesson, and isolates every individual sound',()=>{
  expect(inventory.size).toBe(44);
  for (const {word,ipa,diagram} of lessons) {
    const steps=wordSteps(word,inventory,diagram.kind==='notation'?diagram:undefined);
    expect(steps.length, word).toBeGreaterThan(1);
    if (diagram.kind==='notation') continue;
    expect(steps.some(step=>step.symbol===ipa), word+' contains '+ipa).toBe(true);
    const focus=isolatedSteps(ipa,inventory);
    expect(focus.length, ipa).toBe(2);
    expect(focus[0].end,ipa).not.toEqual(focus[1].end);
    expect(poseAt(focus[0],rest,0)).toEqual(rest);
  }
});

it('shows a vowel glide, a stop release, nasal airflow and the voice distinction',()=>{
  const [start,glide]=isolatedSteps('aʊ',inventory);
  expect(glide.end.crest[1]).toBeLessThan(start.end.crest[1]);
  expect(glide.end.round).toBeGreaterThan(start.end.round);
  expect(isolatedSteps('k',inventory)[1].end.crest[1]).toBeGreaterThan(isolatedSteps('k',inventory)[0].end.crest[1]);
  expect(isolatedSteps('ŋ',inventory)[1].end.velum).toBe(1);
  expect(isolatedSteps('ɡ',inventory)[0].end.velum).toBe(0);
  const [f,v]=['f','v'].map(ipa=>isolatedSteps(ipa,inventory)[1]);
  expect(f.end.lip).toEqual(v.end.lip);
  expect(f.end.tip).toEqual(v.end.tip);
  expect(f.end.crest).toEqual(v.end.crest);
  expect(f.end.foldGap).toBeGreaterThan(v.end.foldGap);
  expect([f.voiced,v.voiced]).toEqual([false,true]);
});

it('moves the glottis for h and prepares the following vowel in hat',()=>{
  const [approach,hold]=isolatedSteps('h',inventory);
  expect(hold.end.foldGap).toBeGreaterThan(approach.end.foldGap);
  const [h,vowel]=wordSteps('hat',inventory);
  expect(h.start.crest).toEqual(vowel.start.crest);
  expect(h.start.foldGap).toBeGreaterThan(vowel.start.foldGap);
});

it('shows stress on its vowel in the word and keeps repeated sounds as separate stops',()=>{
  const banana=lessons.find(l=>l.ipa==='ˈ')!;
  const steps=wordSteps(banana.word,inventory,banana.diagram as Extract<Diagram,{kind:'notation'}>);
  expect(steps.map(s=>s.label)).toEqual(['b','ə','n','ˈɑː','n','ə']);
});

it('lets a learner inspect both ends of an affricate and return to its word without audio',()=>{
  const lesson=lessons.find(l=>l.ipa==='dʒ')!;
  const {container}=render(<ArticulationLesson {...lesson} model={lesson.diagram} inventory={inventory} reducedMotion recording={false} src="/jeep"/>);
  fireEvent.click(screen.getByRole('radio',{name:'/dʒ/ only'}));
  fireEvent.click(screen.getByRole('radio',{name:'Closure'}));
  const tongue=()=>container.querySelector('[data-articulator=tongue]')!.getAttribute('d');
  const closure=tongue();
  fireEvent.click(screen.getByRole('radio',{name:'Release'}));
  expect(tongue()).not.toBe(closure);
  expect(screen.getByRole('button',{name:'Replay movement'})).toBeVisible();
  fireEvent.click(screen.getByRole('radio',{name:'Sound chart'}));
  expect(container.querySelector('.articulation-plate')).toBeVisible();
  fireEvent.click(screen.getByRole('radio',{name:'Whole word'}));
  expect(screen.getByRole('radio',{name:'dʒ'})).toBeVisible();
});

it.each(['ship','sheep'])('replays %s from the start with its gesture and pauses the clip when inspecting a phase', word=>{
  const lesson=lessons.find(item=>item.word===word)!;
  const src='/api/phonetics/audio/'+(word==='ship'?'kit':'fleece');
  const {container,rerender}=render(<ArticulationLesson {...lesson} model={lesson.diagram} inventory={inventory} reducedMotion recording={false} src={src}/>);
  const clip=screen.getByLabelText('Hear '+word+' example') as HTMLAudioElement;
  const play=vi.spyOn(clip,'play').mockResolvedValue(undefined);
  const pause=vi.spyOn(clip,'pause').mockImplementation(()=>{});
  expect(clip).toHaveAttribute('src',src);
  expect(play).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('radio',{name:'p'}));
  clip.currentTime=.4;
  fireEvent.click(screen.getByRole('button',{name:'Replay movement'}));
  expect(play).toHaveBeenCalledOnce();
  expect(clip.currentTime).toBe(0);
  expect(container.querySelector('.word-motion')).toHaveAttribute('data-phase','ʃ');
  Object.defineProperty(clip,'paused',{configurable:true,value:false});
  fireEvent.click(screen.getByRole('button',{name:'Pause movement'}));
  expect(pause).toHaveBeenCalledOnce();
  fireEvent.click(screen.getByRole('button',{name:'Play movement'}));
  fireEvent.click(screen.getByRole('radio',{name:lesson.ipa}));
  expect(pause).toHaveBeenCalledTimes(2);
  rerender(<ArticulationLesson {...lesson} model={lesson.diagram} inventory={inventory} reducedMotion recording src={src}/>);
  expect(screen.getByRole('button',{name:'Play movement'})).toBeDisabled();
});

it('enlarges a selected gesture without restarting it or playing the example',()=>{
  const lesson=lessons.find(item=>item.ipa==='θ')!;
  const {container}=render(<ArticulationLesson {...lesson} model={lesson.diagram} inventory={inventory} reducedMotion recording={false} src="/thin"/>);
  const play=vi.spyOn(HTMLMediaElement.prototype,'play').mockResolvedValue(undefined);
  fireEvent.click(screen.getByRole('radio',{name:'/θ/ only'}));
  const slider=screen.getByRole('slider',{name:'Inspect movement'});
  fireEvent.change(slider,{target:{value:'475'}});
  const tongue=container.querySelector('[data-articulator="tongue"]')!;
  const before=tongue.getAttribute('d');
  fireEvent.click(screen.getByRole('button',{name:'Enlarge diagram'}));
  expect(container.querySelector('.movement-panel')).toHaveAttribute('data-large','true');
  expect(slider).toHaveValue('475');
  expect(tongue).toHaveAttribute('d',before);
  fireEvent.click(screen.getByRole('button',{name:'Shrink diagram'}));
  expect(play).not.toHaveBeenCalled();
  play.mockRestore();
});
