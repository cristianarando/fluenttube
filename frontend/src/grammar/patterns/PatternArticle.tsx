import {byPhrase,usagePosition} from '../usage/model';
import {normalise} from '../model';
import {BookOpen} from 'lucide-react';
import {lessonById, wordById, type Destination} from '../navigation';
import {collections, wordPosition, type Pattern, type PatternIndex, type Placement, type Sense} from './model';
import {PatternFigure} from './PatternFigure';
import {Tabs} from '../../components/ui/Tabs';

const placementNotes: Record<Placement,string> = {
  s:'A noun can go on either side of the particle. A short object pronoun goes between the verb and particle.',
  i:'This use has no direct object.',
  p:'Keep the preposition before its object, including when the object is a pronoun.',
  t:'Keep the particle and preposition together before the object.',
  m:'Place the object between the verb and the particle in this pattern.',
  f:'In this use the object follows the expression.',
};
interface Props {entry:PatternIndex; article:Pattern; sense:Sense; visit:(pos:Destination)=>void}
export function PatternArticle({entry, article, sense, visit}:Props) {
  const collection=collections[entry.collection];
  const guide=byPhrase.get(normalise(entry.word));
  const lesson=lessonById.get(sense.lesson)!;
  return <article className="grammar-article pattern-article" aria-label={entry.word}>
    <div className="grammar-meta">{collection.title}<span>{sense.groups.join(' · ')}</span></div>
    <h2>{entry.word}</h2>
    {article.senses.length>1 && <Tabs
      label={'Uses of '+entry.word}
      value={sense.id}
      className="pattern-senses"
      tabClassName="pattern-sense-tab"
      activeTabClassName="pattern-sense-active"
      onChange={id=>visit(wordPosition(entry,id))}
      options={article.senses.map(s=>({value:s.id,label:s.label}))}
    />}
    <h3 className={article.senses.length>1?'sr-only':undefined}>{sense.label}</h3>
    <p className="grammar-lead">{sense.definition}</p>
    <div className="grammar-form"><b>Form</b><span>{sense.form}</span></div>
    <div className="grammar-pair">{sense.examples.map(example=><blockquote key={example}>{example}</blockquote>)}</div>
    {sense.visual && <PatternFigure visual={sense.visual} word={entry.word}/>}
    {sense.placement && <p><strong>Object position. </strong>{placementNotes[sense.placement]}</p>}
    <p>{sense.note}</p>
    <footer className="pattern-links">
      {guide && <div><b>In context</b><button className="grammar-inline" onClick={()=>visit(usagePosition(guide,entry.word))}>{guide.title} · {guide.focus}</button></div>}
      {sense.related?.length ? <div><b>Compare</b>{sense.related.map(target=>{
        const [id,section]=target.split('#');
        const other=wordById.get(id)!;
        const label=other.senses.find(s=>s.id===section)?.label;
        return <button className="grammar-inline" key={target} onClick={()=>visit(wordPosition(other,section))}>{other.word}{label && ' · '+label}</button>;
      })}</div> : null}
      <div><b>Lesson</b><button className="grammar-inline" onClick={()=>visit({id:lesson.id,section:'form',offset:0})}>{lesson.title}</button></div>
      <a className="grammar-source" href={'https://dictionary.cambridge.org/grammar/british-grammar/'+collection.source} target="_blank" rel="noreferrer"><BookOpen size={14}/>Cambridge English Grammar Today</a>
    </footer>
  </article>;
}
