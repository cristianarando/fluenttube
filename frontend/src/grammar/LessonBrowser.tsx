import {useState} from 'react';
import entries from 'virtual:grammar-index';
import {families, levels, type Entry, type Position, type Section} from './model';
import {terms} from './navigation';

export function LessonBrowser({entry,visit}:{entry:Entry;visit:(pos:Position)=>void}) {
  const [mode,setMode]=useState<'Level'|'Family'|'A–Z'>('Level');
  const [level,setLevel]=useState(entry.level);
  const [family,setFamily]=useState(entry.family);
  const filtered=entries.filter(e=>mode==='Family'?e.family===family:e.level===level);
  const options=mode==='A–Z'?terms:filtered.map(e=>({entry:e,term:e.title,definition:'',section:'form' as Section}));
  return <>
    <div className="grammar-switch" role="group" aria-label="Browse by">{(['Level','Family','A–Z'] as const).map(m=>
      <button key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}</div>
    {mode==='Level' && <div className="grammar-levels" aria-label="Level">{levels.map(l=>
      <button key={l} aria-pressed={l===level} onClick={()=>setLevel(l)}>{l}</button>)}</div>}
    {mode==='Family' && <div className="grammar-families" aria-label="Grammar families">{(Object.keys(families) as (keyof typeof families)[]).map(f=>
      <button key={f} aria-pressed={family===f} onClick={()=>setFamily(f)}>{families[f]}</button>)}</div>}
    <nav className="grammar-topics" aria-label="Topics">{options.map(item=><button key={item.term+item.entry.id}
      aria-current={item.entry.id===entry.id?'page':undefined} onClick={()=>visit({id:item.entry.id,section:item.section,offset:0})}>
      <span>{item.term}{item.definition && <small>{item.definition}</small>}</span><small>{item.entry.level}</small>
    </button>)}</nav>
  </>;
}
