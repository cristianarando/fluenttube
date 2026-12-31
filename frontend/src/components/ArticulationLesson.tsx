import { useMemo, useState } from 'react';
import { Maximize2, Minimize2 } from 'lucide-react';
import { ArticulationPlate, type Diagram } from './ArticulationPlate';
import { AudioClip } from './AudioClip';
import { ChoiceGroup } from './ChoiceGroup';
import { WordMovement } from './WordMovement';
import { isolatedSteps, wordSteps, type SoundInventory } from './articulationMotion';

type View = 'word'|'sound'|'chart';
interface Props {
  word:string; ipa:string; model:Diagram; reducedMotion:boolean; src:string; recording:boolean; inventory:SoundInventory;
}

export function ArticulationLesson({word,ipa,model,reducedMotion,src,recording,inventory}:Props) {
  const wordMotion=useMemo(()=>wordSteps(word,inventory,model.kind==='notation'?model:undefined),[word,inventory,model]);
  const soundMotion=useMemo(()=>isolatedSteps(ipa,inventory),[ipa,inventory]);
  const [view,setView]=useState<View>(wordMotion.length?'word':soundMotion.length?'sound':'chart');
  const [position,setPosition]=useState('0');
  const [large,setLarge]=useState(false);
  const hasDiagram=view!=='chart' || model.kind!=='notation';
  const sizeLabel=large?'Shrink diagram':'Enlarge diagram';
  const options:{value:View;label:string}[]=[];
  if (wordMotion.length) options.push({value:'word',label:'Whole word'});
  if (soundMotion.length) options.push({value:'sound',label:'/'+ipa+'/ only'});
  options.push({value:'chart',label:model.kind==='notation'?'Notation':'Sound chart'});
  const phases = model.kind==='vowel' && model.points.length>1 ? ['Start position','End position'] :
    model.kind==='consonant' && ['stop','affricate'].includes(model.manner) ? ['Closure','Release'] : [];
  return <section className="lesson-panel movement-panel" data-large={large && hasDiagram}>
    <div className="panel-title"><h3>{model.kind==='notation'?'Word rhythm':'How to form it'}</h3>
      <ChoiceGroup label="Articulation view" value={view} onChange={setView} options={options}/>
      {hasDiagram && <button type="button" className="diagram-size quiet-button" aria-label={sizeLabel} title={sizeLabel}
        onClick={()=>setLarge(value=>!value)}>{large ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}</button>}
    </div>
    {view==='chart' ? <>
      <ArticulationPlate model={model} ipa={ipa} progress={Number(position)}/>
      {phases.length>0 && <ChoiceGroup label="Inspect articulation phases" value={position} onChange={setPosition}
        options={phases.map((label,i)=>({label,value:String(i)}))}/>}
      <AudioClip practice disabled={recording} label={'Hear '+word+' example'} src={src}/>
    </> : <WordMovement key={view} word={view==='word'?word:'/'+ipa+'/'} steps={view==='word'?wordMotion:soundMotion}
        example={{src, word}} reducedMotion={reducedMotion} focus={ipa} disabled={recording}/>}
  </section>;
}
