import {Fragment,useState,type ReactNode} from 'react';
import {BookOpen,Highlighter} from 'lucide-react';
import {LessonFigure} from './LessonFigure';
import {families,sections,type Entry,type Lesson,type Section} from './model';
import {lessonWords, wordById, wordTarget} from './navigation';
import type {Destination} from './navigation';
import {CompareExamples} from './CompareExamples';
import {guides,usagePosition} from './usage/model';

interface Props {entry:Entry; lesson:Lesson; follow:(id:string,section:Section)=>void; openWord:(position:Destination)=>void; actions?:ReactNode}
const defaultSource={title:'Cambridge English Grammar Today',url:'https://dictionary.cambridge.org/grammar/british-grammar/'};

export function GrammarArticle({entry,lesson,follow,openWord,actions}:Props) {
  function rich(text:string) {
    return text.split(/(\[\[.*?\]\])/g).map((part,i)=>{
      if (!part.startsWith('[[')) return <Fragment key={i}>{part}</Fragment>;
      const [target,label]=part.slice(2,-2).split('~');
      const [id,section]=target.split('#');
      return <button key={i} className="grammar-inline" onClick={()=>follow(id,section as Section)}>{label}</button>;
    });
  }
  const [highlight,setHighlight]=useState(false);
  const [opening,contrast,context]=lesson.pairs;
  const related=guides.filter(g=>g.lesson===entry.id);
  const source=lesson.source??defaultSource;
  return <article className="grammar-article" aria-label={lesson.title}>
    <section data-section="form" aria-label={sections.form}>
      <div className="grammar-meta"><span>{entry.level}</span>{families[entry.family]}</div>
      <h2 tabIndex={-1}>{lesson.title}</h2><p className="grammar-lead">{rich(lesson.intro)}</p>
      {actions}
      <div className="grammar-form"><b>Form</b><span>{lesson.form}</span></div>
      {lesson.checks?.length ? <Contrast key={lesson.id} checks={lesson.checks}/> : null}
      <div className="grammar-difference">
        <button type="button" aria-pressed={highlight} onClick={()=>setHighlight(!highlight)}><Highlighter size={14}/>Highlight changes</button>
        <CompareExamples {...opening} highlight={highlight}/>
      </div><p>{rich(opening.comment)}</p>
    </section>
    <section data-section="comparison"><h3>{sections.comparison}</h3>
      <CompareExamples {...contrast} highlight={highlight} columns/>
      <p>{rich(contrast.comment)}</p><p>{rich(lesson.detail)}</p>
    </section>
    <section data-section="context"><h3>{sections.context}</h3>
      <CompareExamples {...context} highlight={highlight}/><p>{rich(context.comment)}</p>
      {lesson.notes && <ul>{lesson.notes.map(note=><li key={note}>{rich(note)}</li>)}</ul>}
    </section>
    <section data-section="memory"><h3>{sections.memory}</h3>
      <LessonFigure lesson={lesson}/>
      {lessonWords[entry.id] && <div className="pattern-links"><div><b>Words &amp; patterns</b>
        {lessonWords[entry.id].map(target=>{
          const pos=wordTarget(target);
          return <button className="grammar-inline" key={target} onClick={()=>openWord(pos)}>{wordById.get(pos.id)!.word}</button>;
        })}
      </div></div>}
      {related.length>0 && <div className="pattern-links"><div><b>Vocabulary in context</b>
        {related.map(g=><button className="grammar-inline" key={g.id} onClick={()=>openWord(usagePosition(g))}>{g.title}</button>)}
      </div></div>}
      <a className="grammar-source" href={source.url} target="_blank" rel="noreferrer"><BookOpen size={15}/>{source.title}</a>
    </section>
  </article>;
}

function Contrast({checks}:{checks:NonNullable<Lesson['checks']>}) {
  const [index,setIndex]=useState(0);
  const [choice,setChoice]=useState<number>();
  const check=checks[index];
  const correct=choice===check.answer;
  return <div className="grammar-contrast" role="group" aria-label="Contrast practice">
    <b>Contrast {index+1} of {checks.length}</b>
    <p aria-live="polite">{check.prompt}</p>
    <div className="flex flex-wrap gap-2">
      {check.options.map((option,i)=><button className="secondary-button" key={i}
        aria-pressed={choice===i} onClick={()=>setChoice(i)}>{option}</button>)}
      {checks.length>1 && <button className="quiet-button" onClick={()=>{
        setChoice(undefined);
        setIndex((index+1)%checks.length);
      }}>{index===checks.length-1?'Restart contrasts':'Next contrast'}</button>}
    </div>
    <div role="status">{choice!==undefined && <p><strong>{correct?'Correct.':'Try again.'}</strong> {check.reason}</p>}</div>
  </div>;
}
