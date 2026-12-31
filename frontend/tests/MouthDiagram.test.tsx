import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import catalog from '../../backend/app/content/phonetics.json';
import { ArticulationPlate, type Diagram } from '../src/components/ArticulationPlate';
import { WordMovement } from '../src/components/WordMovement';
import {
  airflowFor, anatomy, isolatedSteps, poseAt, rest, soundInventory, wordSteps, type MouthPose,
} from '../src/components/articulationMotion';

const lessons=catalog.lessons as {ipa:string;word:string;diagram:Diagram}[];
const inventory=soundInventory(lessons);
const isolate=(ipa:string)=>isolatedSteps(ipa,inventory);
const target=(ipa:string)=>isolate(ipa)[1].start;
const word=(text:string)=>wordSteps(text,inventory);
const coords=(pose:MouthPose)=>Object.values(pose).flat() as number[];

afterEach(()=>vi.restoreAllMocks());

it('keeps every gesture continuous and every tongue landmark in order across the full catalogue',()=>{
  for (const {ipa,diagram,word} of lessons) {
    const sequence=wordSteps(word,inventory,diagram.kind==='notation'?diagram:undefined);
    for (const steps of [sequence,isolate(ipa)]) {
      let previous=rest;
      for (const step of steps) {
        const pose=(t:number)=>poseAt(step,previous,t);
        expect(Number.isInteger(step.duration),word).toBe(true);
        expect(pose(0),word).toEqual(previous);
        expect(pose(1),word).toEqual(step.end);
        let last=coords(previous);
        for (let i=1;i<=100;i++) {
          const frame=pose(i/100);
          const current=coords(frame);
          if (!current.every((n,j)=>Number.isFinite(n) && Math.abs(n-last[j])<5)
            || frame.tip[0]>=frame.blade[0] || frame.blade[0]>=frame.crest[0]
            || frame.lip[1]<anatomy.lips[1] || frame.jaw<anatomy.incisor[1]) {
            throw new Error(`Invalid movement in ${word} /${step.symbol}/ at ${i}%`);
          }
          last=current;
        }
        previous=step.end;
      }
    }
  }
});

it('seals the right articulator and releases into air or a narrow channel',()=>{
  const closures=[
    ['p','lip',anatomy.lips],['b','lip',anatomy.lips],
    ['t','tip',anatomy.ridge],['d','tip',anatomy.ridge],
    ['k','crest',anatomy.softPalate],['ɡ','crest',anatomy.softPalate],
    ['tʃ','blade',anatomy.behindRidge],['dʒ','blade',anatomy.behindRidge],
  ] as const;
  for (const [ipa,point,seal] of closures) {
    const [close,release]=isolate(ipa);
    expect(close.end[point],ipa).toEqual(seal);
    expect(airflowFor(close,close.end)).toBe('Air held');
    expect(release.end[point][1],ipa).toBeGreaterThan(seal[1]);
    expect(release.end.foldGap).toBe(close.end.foldGap);
    expect(airflowFor(release,release.end)).toBe(point==='blade'?'Friction':'Air released');
  }
  expect(isolate('tʃ')[1].end).toEqual(target('ʃ'));
  expect(isolate('dʒ')[1].end).toEqual(target('ʒ'));
  const final=word('ship')[2];
  expect(airflowFor(final,final.end)).toBe('Air held');
});

it('distinguishes oral, lateral and nasal routes and the different oral seals',()=>{
  expect(target('m').lip).toEqual(anatomy.lips);
  expect(target('n').tip).toEqual(anatomy.ridge);
  expect(target('ŋ').crest).toEqual(anatomy.softPalate);
  for (const ipa of inventory.keys()) {
    const step=isolate(ipa)[1];
    const nasal=['m','n','ŋ'].includes(ipa);
    expect(step.end.velum,ipa).toBe(nasal?1:0);
    expect(airflowFor(step,step.end)==='Nasal airflow',ipa).toBe(nasal);
  }
  expect(target('l').tip).toEqual(anatomy.ridge);
  expect(airflowFor(isolate('l')[1],target('l'))).toBe('Side airflow');
  expect(word('full')[2].end.crest[0]).toBeGreaterThan(target('l').crest[0]);
  expect(target('r').tip[1]).toBeGreaterThan(anatomy.ridge[1]);
  for (const ipa of ['w','j']) {
    const step=word(ipa==='w'?'wet':'yes')[0];
    expect(step.end.crest).not.toEqual(step.start.crest);
  }
});

it('locates narrow gaps and preserves the same oral posture across voicing pairs',()=>{
  for (const [a,b] of [['p','b'],['t','d'],['k','ɡ'],['f','v'],['θ','ð'],['s','z'],['ʃ','ʒ'],['tʃ','dʒ']]) {
    const {foldGap:open,...voiceless}=target(a);
    const {foldGap:close,...voiced}=target(b);
    expect(voiceless,a).toEqual(voiced);
    expect(open,a).toBeGreaterThan(close);
  }
  expect(target('f').lip).toEqual(anatomy.incisor);
  expect(target('θ').tip[0]).toBeLessThan(anatomy.incisor[0]);
  expect(target('θ').tip[1]).toBeGreaterThan(anatomy.incisor[1]);
  expect(target('s').blade[1]).toBeGreaterThan(anatomy.ridge[1]);
  expect(target('ʃ').blade[1]).toBeGreaterThan(anatomy.behindRidge[1]);
  expect(target('ʃ').blade[0]).toBeGreaterThan(target('s').blade[0]);
});

it('moves the jaw with vowel height and changes lip shape during a glide',()=>{
  expect(target('iː').jaw).toBeLessThan(target('ɪ').jaw);
  expect(target('iː').spread).toBeGreaterThan(target('ɪ').spread);
  expect(target('uː').round).toBeGreaterThan(target('ʊ').round);
  for (const [ipa,model] of inventory) {
    if (model.kind!=='vowel' || model.points.length!==2) continue;
    const {start,end}=isolate(ipa)[1];
    const [first,last]=model.points;
    expect(Math.sign(end.jaw-start.jaw),ipa).toBe(Math.sign(last[1]-first[1]));
    expect(Math.sign(end.crest[0]-start.crest[0]),ipa).toBe(Math.sign(last[0]-first[0]));
    if (model.lips==='round-open') expect(end.round).toBeLessThan(start.round);
    if (model.lips==='to-round') expect(end.round).toBeGreaterThan(start.round);
  }
});

it('uses the very same lip opening, tongue and jaw in the chart and the isolated movement',()=>{
  for (const ipa of ['aɪ','ɔɪ','əʊ','dʒ','k','θ','ŋ']) {
    const model=inventory.get(ipa)!;
    const steps=isolate(ipa);
    const {container,rerender,unmount}=render(<WordMovement steps={steps} reducedMotion word={ipa}/>);
    const outlines=()=>['tongue','jaw','lower lip','front lips > path'].map(name=>{
      const [part,child]=name.split(' > ');
      return container.querySelector(`[data-articulator="${part}"] ${child??''}`)!.getAttribute('d');
    });
    const first=outlines();
    fireEvent.click(screen.getByRole('radio',{name:steps[1].label}));
    const last=outlines();
    rerender(<ArticulationPlate model={model} ipa={ipa} progress={0}/>);
    expect(outlines(),ipa).toEqual(first);
    rerender(<ArticulationPlate model={model} ipa={ipa} progress={1}/>);
    expect(outlines(),ipa).toEqual(last);
    unmount();
  }
});

it('lets a learner inspect a reduced-motion target, seek, pause and resume without resetting the mouth',()=>{
  let tick:FrameRequestCallback=()=>{};
  vi.spyOn(window,'requestAnimationFrame').mockImplementation(callback=>{tick=callback;return 1;});
  vi.spyOn(performance,'now').mockReturnValue(100);
  const {container}=render(<WordMovement steps={word('ship')} word="ship" reducedMotion focus="ɪ"/>);
  const slider=screen.getByRole('slider',{name:'Inspect movement'});
  expect(container.querySelector('.word-motion')).toHaveAttribute('data-phase','ɪ');
  fireEvent.change(slider,{target:{value:1500}});
  const play=()=>fireEvent.click(screen.getByRole('button',{name:'Play movement'}));
  play();
  act(()=>tick(180));
  expect(slider).toHaveValue('1580');
  fireEvent.click(screen.getByRole('button',{name:'Pause movement'}));
  play();
  act(()=>tick(150));
  expect(slider).toHaveValue('1630');
  fireEvent.change(slider,{target:{value:3550}});
  expect(container.querySelector('[data-airflow]')).toBeNull();
  expect(screen.getByText('Air held')).toBeVisible();
});

it('opens stressed vowels and the length mark on their actual word targets in reduced motion',()=>{
  for (const {diagram,ipa,word} of lessons) {
    if (diagram.kind!=='notation') continue;
    const steps=wordSteps(word,inventory,diagram);
    const {unmount}=render(<WordMovement steps={steps} word={word} reducedMotion focus={ipa}/>);
    expect(screen.getByRole('radio',{checked:true})).toHaveTextContent(ipa);
    unmount();
  }
});
