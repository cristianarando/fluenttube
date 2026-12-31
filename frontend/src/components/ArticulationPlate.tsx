import { useId } from 'react';
import { MouthDiagram } from './MouthDiagram';
import { interpolate, soundStep, type Point } from './articulationMotion';

type Place = 'bilabial' | 'labiodental' | 'dental' | 'alveolar' | 'postalveolar' | 'palatal' | 'velar' | 'glottal' | 'labiovelar';
type Manner = 'stop' | 'fricative' | 'affricate' | 'nasal' | 'lateral' | 'approximant';
export type Diagram =
  | { kind: 'vowel'; points: Point[]; lips: string }
  | { kind: 'consonant'; place: Place; manner: Manner; voiced: boolean }
  | { kind: 'notation'; focus: number; syllables: string[] };

const places: Record<Place,string> = {
  bilabial:'Both lips', labiodental:'Upper incisors and lower lip', dental:'Tongue tip and incisors',
  alveolar:'Alveolar ridge', postalveolar:'Post-alveolar region', palatal:'Hard palate',
  velar:'Soft palate (velum)', glottal:'Glottis', labiovelar:'Tongue back and lips',
};
const manners: Record<Manner,string> = {
  stop:'Closure → release', fricative:'Narrow channel · continuous friction', affricate:'Closure → friction',
  nasal:'Oral closure · nasal airflow', lateral:'Central contact · lateral airflow', approximant:'Narrow passage without friction',
};

function VowelChart({model,progress}:{model:Extract<Diagram,{kind:'vowel'}>;progress:number}) {
  const arrow=useId();
  const project=([back,open]:Point):Point=>[46+46*open+(150-46*open)*back,26+86*open];
  const [start,end]=model.points.map(project);
  const [x,y]=end ? [start[0]+(end[0]-start[0])*progress,start[1]+(end[1]-start[1])*progress] : start;
  return <div className="plate-detail vowel-chart">
    <svg viewBox="0 0 216 126" role="img" aria-label={'Vowel quadrilateral. '+(end?'The arrow shows the glide from start to finish.':'The dot marks the vowel.')}>
      <defs><marker id={arrow} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="4" markerHeight="4" orient="auto"><path d="M0 0L8 4L0 8" fill="#88d9ff"/></marker></defs>
      <path d="M46 26H196V112H92Z" fill="#1a2a34" stroke="#8397a5"/>
      <path d="M61 55H196 M77 83H196 M121 26L144 112" stroke="#4b606a" strokeDasharray="3 4"/>
      <text x="36" y="14">Front</text><text x="181" y="14">Back</text>
      <text x="2" y="33">Close</text><text x="44" y="116">Open</text>
      {end && <>
        <path d={`M${start} L${end}`} stroke="#88d9ff" strokeWidth="2.4" markerEnd={`url(#${arrow})`}/>
        <circle cx={start[0]} cy={start[1]} r="3.5" fill="#88d9ff"/>
      </>}
      <circle cx={x} cy={y} r="6" fill="#14232e" stroke="#88d9ff" strokeWidth="2.3"/>
    </svg>
    <p><strong>Vowel position</strong><br/>{end ? 'Follow the arrow in one syllable.' : 'The ring shows the approximate tongue position.'}</p>
  </div>;
}

function SoundChart({model,ipa,progress}:{model:Exclude<Diagram,{kind:'notation'}>;ipa:string;progress:number}) {
  const step=soundStep(ipa,model);
  const pose=interpolate(step.start,step.end,progress);
  const description=model.kind==='vowel' ? 'Vowel chart for /'+ipa+'/.' : places[model.place]+'. '+manners[model.manner]+'.';
  return <>
    <MouthDiagram word={ipa} step={step} pose={pose} description={description}/>
    {model.kind==='vowel' ? <VowelChart model={model} progress={progress}/> :
      <p className="plate-detail"><strong>{places[model.place]}</strong> · {manners[model.manner]}</p>}
  </>;
}

export function ArticulationPlate({model,ipa,progress}:{model:Diagram;ipa:string;progress:number}) {
  return <figure className="articulation-plate">
    <figcaption><span>PHONETICS ATLAS</span><strong>{ipa}</strong></figcaption>
    {model.kind==='notation'
      ? <div className="notation-plate" aria-label="Syllable transcription">{model.syllables.map((s,i) =>
        <div key={i} className={i===model.focus ? 'notation-focus' : ''}><small>SYLLABLE {i+1}</small><b>{s.split(ipa).map((part,n) => <span key={n}>{n>0 && <mark>{ipa}</mark>}{part}</span>)}</b></div>)}</div>
      : <SoundChart model={model} ipa={ipa} progress={progress}/>}
  </figure>;
}
