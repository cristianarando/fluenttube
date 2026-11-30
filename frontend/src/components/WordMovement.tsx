import { useEffect, useMemo, useRef, useState } from 'react';
import { Play, Pause, RotateCcw } from 'lucide-react';
import { ChoiceGroup } from './ChoiceGroup';
import { AudioClip, type ClipPlayback } from './AudioClip';
import { MouthDiagram } from './MouthDiagram';
import { poseAt, rest, type MotionStep } from './articulationMotion';

interface Props {
  word:string;
  steps:MotionStep[];
  reducedMotion:boolean;
  focus?:string;
  example?:{src:string; word:string};
  disabled?:boolean;
}

export function WordMovement({word,steps,reducedMotion,focus,example,disabled}:Props) {
  const player=useRef<ClipPlayback>(null);
  const timeline = useMemo(()=>{
    let total=0;
    return steps.map(step=>{
      const start=total;
      total+=step.duration;
      return {step,start,end:total};
    });
  },[steps]);
  const end=timeline[timeline.length-1].end;
  const cursor=useRef(reducedMotion ? steps[0].duration*.38 : 0);
  const [time,setTime]=useState(cursor.current);
  const [playing,setPlaying]=useState(!reducedMotion && !disabled);
  const [run,setRun]=useState(0);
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
  function hold(index:string) {
    const {start,step}=timeline[Number(index)];
    player.current?.pause();
    setPlaying(false);
    jump(Number(index)===timeline.length-1 ? end : start+step.duration*.90);
  }
  const index=timeline.findIndex(({end:until},i)=>time<until || i===timeline.length-1);
  const {step,start}=timeline[index];
  const pose=poseAt(step,index?steps[index-1].end:rest,(time-start)/step.duration);
  return <><div className="word-motion" data-phase={step.symbol}>
    <MouthDiagram word={word} step={step} pose={pose}/>
    <div className="motion-controls">
      <button className="secondary-button" type="button" disabled={disabled} onClick={()=>{
        if (playing) {
          player.current?.pause();
          setPlaying(false);
        } else {
          player.current?.restart();
          restartMovement();
        }
      }}>{playing ? <Pause size={15}/> : time>=end ? <RotateCcw size={15}/> : <Play size={15}/>}
        {playing ? 'Pause movement' : time>=end ? 'Replay movement' : 'Play movement'}
      </button>
      <ChoiceGroup label="Word articulation phase" value={String(index)} options={steps.map((s,i)=>({value:String(i),label:s.label}))}
        disabled={disabled} onChange={hold} onReselect={hold}/>
    </div>
    <p className="motion-cue"><b>/{step.symbol}/</b> {step.cue}</p>
    <small>{reducedMotion && 'Static pose by default. '}{step.stressed && step.stressed+' · '}
      {step.long && 'Long vowel · '}{focus===step.symbol ? 'Lesson sound · ' : ''}
      {example ? 'Slow movement · hear “'+example.word+'”' : 'Side view · blue marks the target.'}</small>
  </div>
    {example && <AudioClip practice playbackRef={player} src={example.src} label={'Hear '+example.word+' example'} disabled={disabled}
      onListen={reducedMotion ? undefined : restartMovement}/>}
  </>;
}
