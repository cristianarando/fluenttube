import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { ChoiceGroup } from './ChoiceGroup';
import { AudioClip, type ClipPlayback } from './AudioClip';
import { MouthDiagram } from './MouthDiagram';
import { poseAt, positioningAt, rest, type MotionStep } from './articulationMotion';

interface Props {
  word:string;
  steps:MotionStep[];
  reducedMotion:boolean;
  focus?:string;
  example?:{src:string; word:string};
  disabled?:boolean;
}

function movementTimeline(steps:MotionStep[]) {
  let total=0;
  return steps.map(step=>{
    const start=total;
    total+=step.duration;
    // Inspect the actual constriction, before a word releases into its next sound.
    const inspect=step.phase==='finish' ? total : step.phase==='approach' ? total-1 :
      start+Math.round(step.duration*.35);
    return {step,start,end:total,inspect};
  });
}

export function WordMovement({word,steps,reducedMotion,focus,example,disabled}:Props) {
  const player=useRef<ClipPlayback>(null);
  const timeline=useMemo(()=>movementTimeline(steps),[steps]);
  const end=timeline[timeline.length-1].end;
  const isolated=Boolean(steps[0].phase);
  const initial=timeline.find(({step})=>isolated ? step.phase==='hold' :
    step.symbol===focus || (focus && step.label.includes(focus) && ['ˈ','ˌ','ː'].includes(focus))) ?? timeline[0];
  const cursor=useRef(reducedMotion ? initial.inspect : 0);
  const [time,setTime]=useState(cursor.current);
  const [playing,setPlaying]=useState(!reducedMotion && !disabled);
  const [run,setRun]=useState(0);
  const resume=useRef(false);

  useEffect(()=>{
    if (reducedMotion || disabled) setPlaying(false);
  },[reducedMotion,disabled]);
  useEffect(()=>{
    if (!playing) return;
    let frame=0;
    const start=performance.now(), offset=cursor.current;
    function tick(now:number) {
      cursor.current=Math.min(end,offset+Math.max(0,now-start));
      setTime(cursor.current);
      if (cursor.current<end) frame=requestAnimationFrame(tick);
      else setPlaying(false);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[playing,end,run]);

  function jump(position:number) {
    cursor.current=position;
    setTime(position);
  }
  function restartMovement() {
    jump(0);
    setRun(previous=>previous+1);
    setPlaying(true);
  }
  function inspect(position:number) {
    player.current?.pause();
    setPlaying(false);
    resume.current=true;
    jump(position);
  }
  function hold(value:string) {
    const {step,inspect:position,end:until}=timeline[Number(value)];
    if (until===end && step.start===step.end) inspect(end);
    else inspect(position);
  }
  function toggleMovement() {
    if (playing) inspect(time);
    else if (resume.current && time>0 && time<end) setPlaying(true);
    else {
      if (!isolated) player.current?.restart();
      restartMovement();
    }
  }

  const index=timeline.findIndex(({end:until},i)=>time<until || i===timeline.length-1);
  const {step,start}=timeline[index];
  const fraction=(time-start)/step.duration;
  const pose=poseAt(step,index?steps[index-1].end:rest,fraction);
  const positioning=positioningAt(step,fraction);
  const phase=isolated ? step.label : `Sound ${index+1} of ${steps.length}`;
  return <><div className="word-motion" data-phase={step.symbol}>
    <MouthDiagram word={word} step={step} pose={pose} time={time} positioning={positioning}/>
    <div className="motion-track">
      <input type="range" min="0" max={end} step="1" value={time} disabled={disabled}
        aria-label="Inspect movement" aria-valuetext={`${phase}, /${step.symbol}/, ${Math.round(fraction*100)}%`}
        onChange={event=>inspect(event.target.valueAsNumber)}/>
      <div aria-hidden="true">
        {timeline.slice(1).map(({start})=><i key={start} style={{left:(start/end*100)+'%'}}/>)}
      </div>
    </div>
    <div className="motion-controls">
      <button className="secondary-button" type="button" disabled={disabled} onClick={toggleMovement}>
        {playing ? <Pause size={15}/> : time>=end ? <RotateCcw size={15}/> : <Play size={15}/>}
        {playing ? 'Pause movement' : time>=end ? 'Replay movement' : 'Play movement'}
      </button>
      <ChoiceGroup label="Word articulation phase" value={String(index)} options={steps.map((s,i)=>({value:String(i),label:s.label}))}
        disabled={disabled} onChange={hold} onReselect={hold}/>
    </div>
    <p className="motion-cue"><b>/{step.symbol}/</b> {step.cue}</p>
    <small>{reducedMotion && 'Static pose by default. '}{step.stressed && step.stressed+' · '}
      {step.long && 'Long vowel · '}{!isolated && focus===step.symbol && 'Lesson sound · '}
      {isolated && example ? 'Slow movement · audio plays the whole word.' : 'Slow movement · drag to inspect.'}</small>
  </div>
    {example && <AudioClip practice playbackRef={player} src={example.src} label={'Hear '+example.word+' example'} disabled={disabled}
      onListen={reducedMotion || isolated ? undefined : restartMovement}/>}
  </>;
}
