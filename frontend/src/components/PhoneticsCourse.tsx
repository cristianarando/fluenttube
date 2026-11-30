import { useEffect, useRef, useState } from 'react';
import { request, phoneticsAudioUrl } from '../api/client';

import { ChoiceGroup } from './ChoiceGroup';
import { AudioClip } from './AudioClip';

interface Unit { id: string; title: string; example: string; instruction: string; focus: string; completed: boolean; takes?: string[] }
interface Question { id: string; prompt: string; options: { id: string; label: string }[] }

function UnitPractice({ unit, onComplete }: { unit: Unit; onComplete: () => void }) {
  const [question, setQuestion] = useState<Question>();
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function begin() {
    setBusy(true); setError('');
    try {
      setQuestion(await request<Question>(`/phonetics/quizzes/${unit.id}`, { method:'POST' }));
      setFeedback('');
    } catch { setError('Could not load the activity. Please try again.'); }
    finally { setBusy(false); }
  }
  async function choose(option: string) {
    if (!question || busy) return;
    setBusy(true); setError('');
    try {
      const result = await request<{correct:boolean; solution:string; explanation:string}>(`/phonetics/quizzes/${question.id}/answer`, {
        method:'POST', body:JSON.stringify({selected_id:option}) });
      setFeedback((result.correct ? 'Correct. ' : 'Answer: ' + result.solution + '. ') + result.explanation);
      if (result.correct) onComplete();
    } catch { setError('Could not save your answer. Retry the same choice.'); }
    finally { setBusy(false); }
  }
  return <article className="space-y-3 mt-3 rounded-panel bg-surface p-4">
    <h3 className="text-xl">{unit.id} · {unit.title}</h3><p>{unit.instruction}</p>
    <blockquote lang="en" className="border-l-2 border-accent pl-3 text-lg">{unit.example}</blockquote>
    {unit.takes?.length ? <div className="grid sm:grid-cols-2 gap-3">{unit.takes.map((label,i)=><AudioClip key={i} label={label} src={phoneticsAudioUrl('/course/'+unit.id+'/takes/'+i)}/>)}</div> : <AudioClip label="Unit example" src={phoneticsAudioUrl('/audio/'+unit.id)}/>}
    <button className="secondary-button" disabled={busy} onClick={begin}>{question ? 'Repeat activity' : 'Check understanding'}</button>
    {question && <><p>{question.prompt}</p><div className="flex flex-wrap gap-2">{question.options.map(opt => <button key={opt.id} className="secondary-button" disabled={busy || !!feedback} onClick={() => choose(opt.id)}>{opt.label}</button>)}</div></>}
    {feedback && <p role="status">{feedback}</p>}{error && <p role="alert">{error}</p>}
  </article>;
}

export function PhoneticsCourse() {
  const [units,setUnits] = useState<Unit[]>([]);
  const [index,setIndex] = useState(0);
  const [block,setBlock] = useState('A');
  const indexMenu = useRef<HTMLDetailsElement>(null);
  const [error,setError] = useState(false);
  const [retry,setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setError(false);
    request<Unit[]>('/phonetics/course').then(rows => { if (active) {setUnits(rows); setIndex(Math.max(0, rows.findIndex(row=>!row.completed)));} }).catch(() => { if (active) setError(true); });
    return () => { active=false; };
  },[retry]);
  const unit = units[index];
  if (error) return <button onClick={() => setRetry(n => n+1)}>Retry loading course</button>;
  if (!unit) return <p role="status">Loading units…</p>;
  return <div className="course-workspace">
    <header className="course-toolbar"><details ref={indexMenu}
      onToggle={e=>{if(e.currentTarget.open)setBlock(unit.id[0]);}}
      onKeyDown={event=>{if(event.key==='Escape' && indexMenu.current?.open){event.preventDefault();indexMenu.current.open=false;indexMenu.current.querySelector('summary')?.focus();}}}>
      <summary>Course index · {unit.id}</summary>
      <div className="course-index-menu"><ChoiceGroup label="Course block" value={block} onChange={setBlock}
        options={['Sound pairs','Stress and focus','Rhythm and phrasing','Connected speech and variation'].map((label,i)=>({value:'ABCD'[i],label}))}/>
        <div className="course-items">{units.map((u,i)=>u.id.startsWith(block) && <button className="quiet-button" key={u.id} aria-pressed={i===index}
          onClick={()=>{setIndex(i);if(indexMenu.current){indexMenu.current.open=false;indexMenu.current.querySelector('summary')?.focus();}}}>
          {u.completed ? '✓ ' : ''}{u.id} · {u.title}</button>)}</div></div>
    </details><small>{units.filter(u => u.completed).length} of {units.length} units completed</small>
    <nav aria-label="Course units"><button className="quiet-button" disabled={index===0} onClick={()=>setIndex(index-1)}>Previous</button>
      <button className="secondary-button" disabled={index===units.length-1} onClick={()=>setIndex(index+1)}>Next unit</button></nav></header>
    <UnitPractice key={unit.id} unit={unit} onComplete={() => setUnits(rows => rows.map(u => u.id===unit.id ? {...u,completed:true} : u))}/>
  </div>;
}
