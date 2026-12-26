import {useState} from 'react';
import entries from 'virtual:grammar-index';
import {families, levels, type Entry, type Position, type Section} from './model';
import {terms} from './navigation';
import {ChoiceGroup} from '../components/ChoiceGroup';

export function LessonBrowser({entry,visit}:{entry:Entry;visit:(pos:Position)=>void}) {
  const [mode,setMode]=useState<'Level'|'Family'|'A–Z'>('Level');
  const [level,setLevel]=useState(entry.level);
  const [family,setFamily]=useState(entry.family);
  const [more,setMore]=useState(()=>levels.indexOf(entry.level)<3);
  const advanced=levels.slice(3);
  const others=levels.slice(0,3);
  const filtered=entries.filter(e=>mode==='Family'?e.family===family:e.level===level);
  if (mode==='Level') filtered.sort((a,b)=>Number(b.hasChecks)-Number(a.hasChecks));
  const options=mode==='A–Z'?terms:filtered.map(e=>({entry:e,term:e.title,definition:'',section:'form' as Section}));
  return <>
    <ChoiceGroup<'Level'|'Family'|'A–Z'>
      size="sm"
      label="Browse by"
      value={mode}
      onChange={setMode}
      className="grammar-switch-group"
      options={[{value:'Level',label:'Level'},{value:'Family',label:'Family'},{value:'A–Z',label:'A–Z'}]}
    />
    {mode==='Level' && <div className="grammar-levels" role="group" aria-label="Level">
      {advanced.map(l=><button type="button" key={l} aria-pressed={l===level} onClick={()=>setLevel(l)}>{l}</button>)}
      <button type="button" aria-expanded={more} onClick={()=>{
        if (more && others.includes(level)) setLevel('B2');
        setMore(!more);
      }}>{more?'Less':'More levels'}</button>
      {more && others.map(l=><button type="button" key={l} aria-pressed={l===level} onClick={()=>setLevel(l)}>{l}</button>)}
    </div>}
    {mode==='Family' && <div className="grammar-families" aria-label="Grammar families">{(Object.keys(families) as (keyof typeof families)[]).map(f=>
      <button type="button" key={f} aria-pressed={family===f} onClick={()=>setFamily(f)}>{families[f]}</button>)}</div>}
    <nav className="grammar-topics" aria-label="Topics">{options.map(item=><button type="button" key={item.term+item.entry.id}
      aria-current={item.entry.id===entry.id?'page':undefined} onClick={()=>visit({id:item.entry.id,section:item.section,offset:0})}>
      <span>{item.term}{item.definition && <small>{item.definition}</small>}</span><small>{item.entry.hasChecks && mode==='Level'
        ? <span className="grammar-practice-mark">Contrasts</span> : item.entry.level}</small>
    </button>)}</nav>
  </>;
}
