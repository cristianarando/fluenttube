import {ArrowRight} from 'lucide-react';
import type {Lesson} from './model';

const timelines:Record<string,{points:[string,string,string];span:string}> = {
  'future-perfect-continuous':{points:['Monitoring begins','Today','Friday'],span:'Six weeks of monitoring by Friday'},
  'past-perfect':{points:['Train departs','I arrive','I tell the story'],span:'Departure is already past at arrival'},
  'perfect-experience':{points:['Earlier event','Period stays open','Now'],span:'Looking back from now'},
  'past-continuous':{points:['Cooking begins','I arrive','Cooking continues'],span:'Arrival falls inside the activity'},
  'future-perfect':{points:['Installation starts','Work progresses','May checkpoint'],span:'Forty meters fitted by the checkpoint'},
  'perfect-continuous':{points:['Writing begins','Activity unfolds','Now'],span:'Recent activity viewed from now'},
};
const clauses:Record<string,[string,string,string][]> = {
  'negative-inversion':[['Only after the sample cooled','did','the crack appear.'],['Only the second sample','developed','a crack.']],
  'negation-scope':[['The board','didn’t agree','to publish.'],['The board agreed','not to publish','the findings.']],
  'focus-position':[['Only Maya','reviewed','the estimate.'],['Maya reviewed','only the estimate','that day.']],
};
export function LessonFigure({lesson}:{lesson:Lesson}) {
  const line=timelines[lesson.id];
  const brackets=clauses[lesson.id];
  if(line) return <figure className="grammar-diagram grammar-timeline">
    <div className="timeline-span">{line.span}</div>
    <ol>{line.points.map(p=><li key={p}><span>{p}</span></li>)}</ol>
    <figcaption>{lesson.diagram.caption}</figcaption></figure>;
  if(brackets) return <figure className="grammar-diagram grammar-brackets">{brackets.map((row,i)=>
    <div key={i}>{row.map((part,j)=><span key={part} data-mark={j===1}>{part}</span>)}</div>)}
    <figcaption>{lesson.diagram.caption}</figcaption></figure>;
  if(lesson.id==='institutional-articles') return <figure className="grammar-diagram grammar-scene">
    <img src="/grammar/at-school.webp" width="960" height="480" loading="lazy" alt="A pupil attending a lesson and a surveyor visiting the same school building."/>
    <div><span>At school · attending lessons</span><span>At the school · visiting the site</span></div>
    <figcaption>{lesson.diagram.caption}</figcaption></figure>;
  return <figure className="grammar-diagram"><ol>{lesson.diagram.steps.map((step,i)=><li key={i}>{i>0 && <ArrowRight size={15} aria-hidden/>}<span>{step}</span></li>)}</ol><figcaption>{lesson.diagram.caption}</figcaption></figure>;
}
