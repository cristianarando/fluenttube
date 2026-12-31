import teachingReadings from '../../../shared/teaching-readings.json';
import type { Diagram } from './ArticulationPlate';
import { splitReading } from './phoneticsNavigation';

export type Point = [number, number];
type Consonant = Extract<Diagram, {kind:'consonant'}>;
type Vowel = Extract<Diagram, {kind:'vowel'}>;
type Sound = Vowel | Consonant;
export type SoundInventory = ReadonlyMap<string,Sound>;
type Target = 'tip' | 'blade' | 'crest' | 'lip' | 'glottis';
export interface MouthPose {
  tip:Point; blade:Point; crest:Point; lip:Point;
  jaw:number; round:number; spread:number; velum:number; foldGap:number;
}
export interface MotionStep {
  symbol:string; label:string; cue:string; target:Target; voiced:boolean; model:Sound;
  start:MouthPose; end:MouthPose; duration:number; stressed?:string; long:boolean; phase?:'approach'|'hold'|'start'|'finish';
}

// Coordinates in the left-facing section. The jaw tracks the lower incisors,
// independently of lower lip protrusion. A raised velum (0) seals the nose.
export const anatomy = {
  lips:[46,104], incisor:[66,106], ridge:[97,78], behindRidge:[117,68], softPalate:[200,69],
} satisfies Record<string,Point>;

export const rest:MouthPose = {
  tip:[86,125], blade:[109,116], crest:[150,105], lip:[46,125],
  jaw:119, round:0, spread:0, velum:0, foldGap:.3,
};

export function soundInventory(lessons: ReadonlyArray<{ipa:string; diagram:Diagram}>): SoundInventory {
  const sounds = new Map<string,Sound>();
  for (const lesson of lessons) if (lesson.diagram.kind !== 'notation') sounds.set(lesson.ipa,lesson.diagram);
  return sounds;
}

function between(a:number,b:number,t:number) { return a+(b-a)*t; }
export function interpolate(a:MouthPose,b:MouthPose,t:number):MouthPose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const blend = (key:'tip'|'blade'|'crest'|'lip'):Point => [between(a[key][0],b[key][0],t),between(a[key][1],b[key][1],t)];
  const tip=blend('tip');
  // The tip must rise over the lower incisors before it can extend between
  // the teeth for /θ, ð/. Follow the same arc backwards into the next vowel.
  const reach=Math.min(1,Math.max(0,(82-tip[0])/8));
  tip[1]=between(tip[1],111,reach);
  const jaw=between(between(a.jaw,b.jaw,t),123,reach);
  return {
    tip, blade:blend('blade'), crest:blend('crest'), lip:blend('lip'),
    jaw, round:between(a.round,b.round,t), spread:between(a.spread,b.spread,t),
    velum:between(a.velum,b.velum,t), foldGap:between(a.foldGap,b.foldGap,t),
  };
}

function vowelPose([back, open]:Point, round:number, spread:number):MouthPose {
  const tip:Point=[84+6*back,116+24*open];
  const crest:Point=[124+68*back,72+48*open];
  return {
    tip, blade:[between(tip[0],crest[0],.38), between(tip[1],crest[1],.44)], crest,
    lip:[46-12*round+3*spread,115+32*open], jaw:110+30*open, round, spread, velum:0, foldGap:.1,
  };
}

function tonguePosition([back,open]:Point) {
  const height=open<.32?'high':open>.68?'low':'at mid-height';
  const place=back<.34?'at the front':back>.66?'at the back':'in the centre';
  return height+' '+place;
}

function glideCue([back,open]:Point,[toBack,toOpen]:Point) {
  const direction=toBack>.66?'the back':toBack<.34?'the front':'the centre';
  if (Math.abs(toOpen-open)<.08) return 'Move the tongue towards '+direction+' at about the same height.';
  const move=toOpen<open ? 'Raise' : 'Lower';
  if (Math.abs(toBack-back)<.08) return move+' the tongue at '+direction+'.';
  return move+' the tongue and glide towards '+direction+'.';
}

function vowelStep(symbol:string, model:Vowel):MotionStep {
  const [first,last=first] = model.points;
  const rounded = model.lips==='round' || model.lips==='round-open';
  const spread = model.lips==='spread' ? 1 : 0;
  const rounding = symbol==='uː' ? 1 : symbol==='ʊ' || symbol==='ʊə' ? .55 : symbol==='ɒ' ? .65 : .85;
  const start = vowelPose(first,rounded ? rounding : 0,spread);
  const end = last===first ? start : vowelPose(last,model.lips==='to-round' ? .6 : 0,spread*.35);
  const lips = model.lips==='round-open'?'Let the lips unround.':model.lips==='to-round'?'Round the lips as you glide.':
    rounded?'Round the lips.':spread?'Spread the lips slightly.':'Keep the lips relaxed.';
  const cue = model.points.length>1 ? glideCue(first,last)+' '+lips :
    'Keep the tongue '+tonguePosition(first)+'. '+lips;
  return {symbol,model,label:symbol,cue,target:'crest',voiced:true,start,end,duration:model.points.length>1?1700:1250,long:symbol.includes('ː')};
}

const postalFriction:Partial<MouthPose> = {
  tip:[91,101], blade:[117,74], crest:[149,85], lip:[41,117], round:.4, jaw:112,
};
const consonantPlaces:Record<Consonant['place'],{shape:Partial<MouthPose>; target:Target; cue:string}> = {
  bilabial:{shape:{lip:anatomy.lips,jaw:113},target:'lip',cue:'Bring both lips together.'},
  labiodental:{shape:{lip:anatomy.incisor,jaw:117},target:'lip',cue:'Rest the upper front teeth on the lower lip and let air pass.'},
  dental:{shape:{tip:[58,111],blade:[98,108],jaw:123,lip:[46,126]},target:'tip',cue:'Bring the tongue tip between the teeth. Leave a thin gap below the upper teeth for air.'},
  alveolar:{shape:{tip:anatomy.ridge,blade:[119,92],crest:[154,98],lip:[46,119],jaw:114},target:'tip',cue:'Touch the tongue tip to the ridge just behind the upper teeth.'},
  postalveolar:{shape:postalFriction,target:'blade',cue:'Raise the tongue blade just behind the ridge and round the lips slightly.'},
  palatal:{shape:{tip:[83,118],blade:[106,91],crest:[140,68],lip:[48,117],jaw:112,spread:.5},target:'crest',cue:'Lift the front of the tongue close to the hard palate. Leave space for air to flow freely.'},
  velar:{shape:{blade:[130,109],crest:anatomy.softPalate},target:'crest',cue:'Lift the back of the tongue to the soft palate.'},
  glottal:{shape:{},target:'glottis',cue:'Open the vocal folds for a soft breath. Let air pass freely through the mouth.'},
  labiovelar:{shape:{blade:[131,108],crest:[191,79],lip:[34,114],round:1,jaw:113},target:'lip',cue:'Round both lips closely and raise the back of the tongue without touching the soft palate.'},
};

function consonantStep(symbol:string,model:Consonant):MotionStep {
  const {place,manner,voiced} = model;
  const location = consonantPlaces[place];
  let start = {...rest,...location.shape,foldGap:voiced ? .1 : place==='glottal' ? .95 : .55};
  let {cue,target} = location;
  if (place==='alveolar' && manner==='fricative') {
    start={...start,tip:[82,111],blade:[97,83],crest:[145,103],lip:[48,114],jaw:110,spread:.5};
    cue='Keep the tip low. Narrow the channel at the ridge with the tongue blade and direct a hiss forwards.';
    target='blade';
  }
  if (place==='postalveolar' && manner==='approximant') {
    start={...start,tip:[109,88],blade:[131,99],crest:[165,88],lip:[42,119],jaw:115};
    target='tip'; cue='Draw the tip slightly back. Keep a gap above it and let the air flow without friction.';
  }
  if (manner==='nasal') {start={...start,velum:1};cue+=' Lower the soft palate so air passes through the nose.';}
  if (manner==='lateral') cue+=' Keep contact in the centre and let air pass along the sides.';
  let end=start;
  if (manner==='stop') {
    end={...interpolate(start,rest,.75),foldGap:start.foldGap};
    cue+=' Briefly block the air, then release the closure.';
  } else if (manner==='affricate') {
    // The release has the same narrow post-alveolar channel as /ʃ/ and /ʒ/.
    start={...start,tip:[96,93],blade:anatomy.behindRidge,crest:[149,82]};
    cue='Seal the passage just behind the ridge, then open a narrow channel for friction.';
  }
  return {symbol,model,label:symbol,cue,start,end,target,voiced,duration:end===start?1150:1450,long:false};
}

export function soundStep(symbol:string,model:Sound) {
  return model.kind==='vowel' ? vowelStep(symbol,model) : consonantStep(symbol,model);
}

export function isolatedSteps(symbol:string,inventory:SoundInventory):MotionStep[] {
  const model=inventory.get(symbol);
  if (!model) return [];
  const step=soundStep(symbol,model);
  if (model.kind==='vowel' && model.points.length>1) {
    const startLips=step.start.round?' Round the lips.':step.start.spread?' Spread the lips slightly.':' Keep the lips relaxed.';
    const endLips=step.end.round?' Round the lips.':step.start.round?' Relax the lip rounding.':'';
    return [
      {...step,label:'Start',phase:'start',cue:'Start with the tongue '+tonguePosition(model.points[0])+'.'+startLips,end:step.start,duration:850},
      {...step,label:'Glide',phase:'finish',cue:glideCue(model.points[0],model.points[1])+endLips+' Keep it to one syllable.',duration:1200},
    ];
  }
  if (model.kind==='consonant' && (model.manner==='affricate' || model.manner==='stop')) {
    const affricate=model.manner==='affricate';
    return [
      {...step,label:'Closure',phase:'start',end:step.start,duration:850,cue:affricate ?
        'Close the passage with the blade of the tongue just behind the ridge.' :
        consonantPlaces[model.place].cue+' Hold the seal briefly.'},
      {...step,label:'Release',phase:'finish',duration:950,cue:affricate ?
        'Ease the closure into a narrow gap. Let the air hiss through.' :
        'Open the closure and let the trapped air escape.'},
    ];
  }
  return [{...step,label:'Approach',phase:'approach',start:rest,end:interpolate(rest,step.start,.65),duration:600},
    {...step,label:'Hold',phase:'hold',duration:1300}];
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
    const step=soundStep(symbol,model);
    if (stress && model.kind==='vowel') {
      step.stressed=stress==='ˈ'?'Primary stress':'Secondary stress';
      if (notation) step.label=stress+symbol;
      step.duration*=stress==='ˈ'?1.28:1.12;
      stress='';
    }
    if (step.long) step.duration*=1.2;
    step.duration=Math.round(step.duration);
    steps.push(step);
  }
  for (let i=0;i<steps.length;i++) {
    const step=steps[i], {model}=step, next=steps[i+1];
    if (model.kind!=='consonant') continue;
    if (model.place==='glottal' && next) {
      step.start=step.end={...next.start,foldGap:step.start.foldGap};
      step.cue='Open the vocal folds for a soft breath. Shape the mouth for /'+next.symbol+'/.';
    }
    if (model.manner==='lateral' && !next) {
      step.start=step.end={...step.start,blade:[128,100],crest:[187,83]};
      step.cue='Touch the tongue tip to the ridge and raise the back of the tongue for a dark l. Air flows around the sides.';
    }
    if (model.manner==='stop' && !next) {
      // A British word-final stop may have no audible release.
      step.end=step.start;
      step.cue=consonantPlaces[model.place].cue+' The final closure can end with little audible release.';
    } else if (next && (model.manner==='stop' || step.symbol==='j' || step.symbol==='w')) {
      // Release towards the following sound, without returning to a neutral mouth.
      step.end={...interpolate(step.start,next.start,.65), foldGap:step.start.foldGap, velum:step.start.velum};
      if (model.manner==='approximant') step.cue+=' Glide into /'+next.symbol+'/.';
    }
  }
  return steps;
}

export function airflowFor(step:MotionStep, pose:MouthPose) {
  const {model}=step;
  if (model.kind==='vowel') return 'Oral airflow';
  if (model.manner==='nasal') return 'Nasal airflow';
  if (model.manner==='lateral') return 'Side airflow';
  if (model.place==='glottal') return 'Soft breath';
  if (model.manner==='stop' || model.manner==='affricate') {
    const target=step.target;
    if (target!=='glottis' && Math.hypot(pose[target][0]-step.start[target][0],pose[target][1]-step.start[target][1])<1.5) return 'Air held';
    return model.manner==='stop' ? 'Air released' : 'Friction';
  }
  return model.manner==='fricative' ? 'Friction' : 'Oral airflow';
}

const arrival=.28;
export function positioningAt(step:MotionStep,fraction:number) {
  return step.phase==='approach' || (step.phase!=='finish' && fraction<arrival);
}

export function poseAt(step:MotionStep,previous:MouthPose,fraction:number):MouthPose {
  const smooth=(n:number)=>n*n*(3-2*n);
  if (positioningAt(step,fraction)) {
    const t=Math.max(0,Math.min(1,fraction/(step.phase==='approach'?1:arrival)));
    if (step.phase==='approach') return interpolate(step.start,step.end,t*t*(1.5-.5*t));
    return interpolate(previous,step.start,step.phase==='hold' ? t*(2-t) : smooth(t));
  }
  // A separate release or glide already starts on the first target.
  const onset=step.phase==='finish' ? .04 : .38;
  const internal=Math.min(1,Math.max(0,(fraction-onset)/(.87-onset)));
  return interpolate(step.start,step.end,smooth(internal));
}
