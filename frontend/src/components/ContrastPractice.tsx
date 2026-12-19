import { useEffect, useRef, useState } from 'react';
import { AudioClip } from './AudioClip';
import { phoneticsAudioUrl } from '../api/client';
import type { UseRecorderReturn } from '../hooks/useRecorder';

const pairs = [
  { lessons:['kit','fleece'], words:['ship','sheep'], image:'ship-sheep', cue:'Left: relax your jaw for ship. Right: raise the front of the tongue closer to the palate for sheep. Listen for the vowel quality as well as its length.' },
  { lessons:['f','v'], words:['fan','van'], image:'fan-van', cue:'Rest the edge of your upper teeth on your lower lip for both words. Sustain f, then add a gentle buzz for v. Feel the change at your throat.' },
  { lessons:['theta','s'], words:['thin','sin'], image:'thin-sin', cue:'Left: bring your tongue tip to the edge of your upper teeth for thin. Right: draw it behind your teeth and direct a narrow stream of air forwards for sin.' },
];

export const contrastFor = (lessonId:string) => pairs.find(item => item.lessons.includes(lessonId));

export function ContrastPractice({lessonId, recorder}: {lessonId:string; recorder:UseRecorderReturn}) {
  const pair = contrastFor(lessonId);
  const player = useRef<HTMLAudioElement>(null);
  const [target,setTarget] = useState<string>();
  const [heard,setHeard] = useState(false);
  const [feedback,setFeedback] = useState('');
  const recording = ['recording','stopping','requesting_permission'].includes(recorder.state);
  useEffect(() => { if (recording) player.current?.pause(); }, [recording]);
  if (!pair) return null;
  function play(word:string, blind=false) {
    const el=player.current;
    if (!el || recording) return;
    setTarget(blind ? word : undefined); setHeard(false); setFeedback('');
    el.src=phoneticsAudioUrl('/examples/'+word);
    void el.play().catch(()=>setFeedback('Could not play the example. Try again.'));
  }
  return <section className="space-y-2" aria-label="Contrast practice">
    <h3 className="font-semibold">{pair.words.join(' / ')}</h3>
    <div className="overflow-hidden rounded border border-border"><img className="w-full max-h-56 object-contain bg-black" src={'/phonetics/'+pair.image+'.webp'} alt={pair.cue}/>
      <div className="grid grid-cols-2 bg-surface text-center text-sm font-semibold py-1">{pair.words.map(word=><span key={word}>{word}</span>)}</div></div>
    <p className="text-sm">{pair.cue}</p>
    <audio ref={player} onEnded={()=>setHeard(true)}/>
    <div className="flex flex-wrap gap-2">{pair.words.map(word=><button key={word} className="secondary-button" disabled={recording} onClick={()=>play(word)}>Hear {word}</button>)}
      <button className="secondary-button" disabled={recording} onClick={()=>play(pair.words[crypto.getRandomValues(new Uint8Array(1))[0]%2],true)}>Blind comparison</button></div>
    {target && <div>Which word did you hear? {pair.words.map(w=><button key={w} className="secondary-button" disabled={!heard || !!feedback} onClick={()=>setFeedback(w===target?'Correct. You heard '+target+'.':'You heard '+target+'. Listen to both words again.')}>{w}</button>)}</div>}
    {feedback && <p role="status">{feedback}</p>}
    {pair.image==='ship-sheep' && <details><summary>Hear a British speaker</summary>{pair.words.map(w=><AudioClip key={w} label={'a '+w} src={'/phonetics/a-'+w+'.ogg'} disabled={recording}/>)}<small>Judith Franck, Association Shtooka · CC BY 3.0 US · Wikimedia Commons</small></details>}
  </section>;
}
