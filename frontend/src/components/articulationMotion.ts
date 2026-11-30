import teachingReadings from '../../../shared/teaching-readings.json';
import type { Diagram } from './ArticulationPlate';
import { splitReading } from './phoneticsNavigation';

type Point = [number, number];
type Consonant = Extract<Diagram, {kind:'consonant'}>;
type Vowel = Extract<Diagram, {kind:'vowel'}>;
type Sound = Vowel | Consonant;
export type SoundInventory = ReadonlyMap<string,Sound>;
type Target = 'tip' | 'blade' | 'crest' | 'lip' | 'glottis';
export interface MouthPose {
  tip:Point; crest:Point; lip:Point; round:number; velum:number; foldGap:number;
}
export interface MotionStep {
  symbol:string; label:string; cue:string; target:Target; voiced:boolean; air:string;
  start:MouthPose; end:MouthPose; duration:number; stressed?:string; long:boolean;
}
export const rest: MouthPose = {tip:[84,127],crest:[150,109],lip:[50,125],round:0,velum:0,foldGap:.30};

export function soundInventory(lessons: ReadonlyArray<{ipa:string; diagram:Diagram}>): SoundInventory {
  const sounds = new Map<string,Sound>();
  for (const lesson of lessons) if (lesson.diagram.kind !== 'notation') sounds.set(lesson.ipa,lesson.diagram);
  return sounds;
}

function between(a:number,b:number,t:number) { return a+(b-a)*t; }
export function interpolate(a:MouthPose,b:MouthPose,t:number):MouthPose {
  const blend = (key:'tip'|'crest'|'lip'):Point => [between(a[key][0],b[key][0],t),between(a[key][1],b[key][1],t)];
  return {tip:blend('tip'),crest:blend('crest'),lip:blend('lip'),round:between(a.round,b.round,t),velum:between(a.velum,b.velum,t),foldGap:between(a.foldGap,b.foldGap,t)};
}

function vowelPose([back, open]:Point,round:number):MouthPose {
  return {tip:[80+3*back,116+22*open],crest:[114+77*back,65+48*open],
    lip:[50-round*12,115+29*open],round,velum:0,foldGap:.10};
}
function tonguePosition([back,open]:Point) {
  const height=open<.32?'high':open>.68?'low':'at mid-height';
  const place=back<.34?'at the front':back>.66?'at the back':'in the centre';
  return height+' '+place;
}

function vowelStep(symbol:string, model:Vowel):MotionStep {
  const [first,last=first] = model.points;
  const rounded = model.lips==='round' || model.lips==='round-open';
  const start = vowelPose(first,rounded ? 1 : 0);
  const end = vowelPose(last,model.lips==='to-round' || model.lips==='round' ? 1 : 0);
  const lips = model.lips==='round-open'?'Let the lips unround.':model.lips==='to-round'?'Round the lips as you glide.':
    rounded?'Round the lips.':model.lips==='spread'?'Keep the lips spread.':'Keep the lips relaxed.';
  const cue = model.points.length>1 ? 'Glide from '+tonguePosition(first)+' to '+tonguePosition(last)+' in one syllable. '+lips :
    'Keep the tongue '+tonguePosition(first)+'. '+lips;
  return {symbol,label:symbol,cue,target:'crest',voiced:true,air:'',start,end,duration:model.points.length>1?1700:1250,long:symbol.includes('ː')};
}

// Shape targets follow the atlas place/manner model. Front is left in the side view.
const consonantPlaces:Record<Consonant['place'],{shape:Partial<MouthPose>; target:Target; cue:string}> = {
  bilabial:{shape:{lip:[44,103]},target:'lip',cue:'Bring both lips together.'},
  labiodental:{shape:{lip:[67,109]},target:'lip',cue:'Rest the upper front teeth on the lower lip and let air pass.'},
  dental:{shape:{tip:[61,110]},target:'tip',cue:'Bring the tongue tip to the edge of the upper teeth and leave a gap for air.'},
  alveolar:{shape:{tip:[98,83],crest:[144,99]},target:'tip',cue:'Touch the tongue tip to the ridge just behind the upper teeth.'},
  postalveolar:{shape:{tip:[95,100],crest:[120,75],lip:[40,117],round:.4},target:'blade',cue:'Raise the tongue blade just behind the ridge and round the lips slightly.'},
  palatal:{shape:{crest:[138,61],lip:[49,119]},target:'crest',cue:'Lift the front of the tongue close to the hard palate, then glide into the vowel.'},
  velar:{shape:{crest:[200,67]},target:'crest',cue:'Lift the back of the tongue to the soft palate.'},
  glottal:{shape:{},target:'glottis',cue:'Open the vocal folds for a soft breath. In hat, the mouth prepares for the vowel.'},
  labiovelar:{shape:{crest:[190,75],lip:[36,115],round:1},target:'lip',cue:'Round both lips and raise the back of the tongue. Open into the next sound.'},
};

function consonantStep(symbol:string,model:Consonant):MotionStep {
  const {place,manner,voiced} = model;
  const location = consonantPlaces[place];
  let start = {...rest,...location.shape,foldGap:voiced ? .10 : place==='glottal' ? .95 : .52};
  let cue = location.cue;
  let target = location.target;
  if (place==='alveolar' && manner==='fricative') {
    start={...start,tip:[92,101],crest:[111,82],lip:[48,118]};
    cue='Narrow the channel behind the upper teeth and direct a hiss forwards.';
    target='blade';
  }
  if (place==='postalveolar' && manner==='approximant') {
    start={...start,tip:[107,94],crest:[146,85]};
    target='tip'; cue='Draw the tongue slightly back. Keep a gap above it and let the air flow without friction.';
  }
  if (manner==='nasal') {start={...start,velum:1};cue+=' Lower the soft palate so air passes through the nose.';}
  if (manner==='lateral') cue+=' Keep contact in the centre and let air pass along the sides.';
  let end=start;
  if (manner==='stop') {
    end=interpolate(start,rest,.62);
    cue+=' Briefly block the air, then release the closure.';
  } else if (manner==='affricate') {
    start={...start,tip:[109,76],crest:[129,68]};
    end={...start,tip:[103,92],crest:[130,77]};
    target='tip'; cue='Seal the passage just behind the ridge, then open a narrow channel for friction.';
  }
  const air = manner==='nasal'?'Nasal airflow':manner==='lateral'?'Side airflow':place==='glottal'?'Open glottis':'';
  return {symbol,label:symbol,cue,start,end,target,voiced,air,duration:end===start?1150:1450,long:false};
}

export function isolatedSteps(symbol:string,inventory:SoundInventory):MotionStep[] {
  const model=inventory.get(symbol);
  if (!model) return [];
  const step=model.kind==='vowel'?vowelStep(symbol,model):consonantStep(symbol,model);
  const moving = model.kind==='vowel' ? model.points.length>1 : ['affricate','stop'].includes(model.manner);
  if (moving) {
    const labels=model.kind==='vowel'?['Start','Glide']:['Closure','Release'];
    const firstCue=model.kind==='vowel' ? 'Start with the tongue '+tonguePosition(model.points[0])+'.' :
      model.manner==='affricate' ? 'Close the passage with the blade of the tongue just behind the ridge.' :
      consonantPlaces[model.place].cue+' Hold the seal briefly.';
    const lastCue=model.kind==='vowel' ? 'Finish with the tongue '+tonguePosition(model.points[1])+'.'+(model.lips==='to-round'?' Round your lips as you finish.':model.lips==='round-open'?' Relax the lip rounding.':'') :
      model.manner==='affricate' ? 'Ease the closure into a narrow gap. Let the air hiss through.' :
      'Open the closure and let the trapped air escape.';
    return [{...step,label:labels[0],cue:firstCue,end:step.start,duration:950},
      {...step,label:labels[1],cue:lastCue,duration:1150}];
  }
  return [{...step,label:'Approach',start:rest,end:interpolate(rest,step.start,.55),duration:800},
    {...step,label:'Hold',duration:1300}];
}

const examples:Record<string,string[]> = teachingReadings;
export function wordSteps(word:string, inventory:SoundInventory, notation?: Extract<Diagram,{kind:'notation'}>):MotionStep[] {
  const reading = notation ? notation.syllables.join('') : examples[word]?.[0];
  if (!reading) return [];
  const steps:MotionStep[]=[];
  let stress='';
  for (const symbol of splitReading(reading,[...inventory.keys()])) {
    if (symbol==='ˈ' || symbol==='ˌ') {stress=symbol; continue;}
    const model=inventory.get(symbol);
    if (!model) return [];
    const step=model.kind==='vowel'?vowelStep(symbol,model):consonantStep(symbol,model);
    if (stress && model.kind==='vowel') {
      step.stressed=stress==='ˈ'?'Primary stress':'Secondary stress';
      if (notation) step.label=stress+symbol;
      step.duration*=stress==='ˈ'?1.28:1.12;
      stress='';
    }
    if (step.long) step.duration*=1.2;
    steps.push(step);
  }
  for (let i=0;i<steps.length;i++) {
    const step=steps[i], model=inventory.get(step.symbol);
    if (model?.kind==='consonant' && model.place==='glottal' && steps[i+1]) {
      step.start=step.end={...steps[i+1].start,foldGap:step.start.foldGap};
    }
    if (step.symbol==='l' && i===steps.length-1) {
      step.start=step.end={...step.start,crest:[187,83]};
      step.cue='Touch the tongue tip to the ridge and raise the back of the tongue for a dark l. Air flows around the sides.';
    }
    // A British word-final stop can be unreleased. Show the closure at the end of the example.
    if (i===steps.length-1 && model?.kind==='consonant' && model.manner==='stop') {
      step.end=step.start;
      step.cue=consonantPlaces[model.place].cue+' The final closure can end with little audible release.';
    }
  }
  return steps;
}

// Within each slow teaching beat, approach from the previous sound, then carry out its gesture.
export function poseAt(step:MotionStep,previous:MouthPose,fraction:number):MouthPose {
  const smooth=(n:number)=>n*n*(3-2*n);
  if (fraction<.28) return interpolate(previous,step.start,smooth(fraction/.28));
  const internal=Math.max(0,Math.min(1,(fraction-.38)/.49));
  return interpolate(step.start,step.end,smooth(internal));
}
