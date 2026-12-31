import { useId } from 'react';
import { airflowFor, anatomy, type MotionStep, type MouthPose, type Point } from './articulationMotion';

interface Props {
  word:string;
  step:MotionStep;
  pose:MouthPose;
  time?:number;
  positioning?:boolean;
  description?:string;
}

const focusNames = {tip:'Tongue tip', blade:'Tongue blade', crest:'Tongue body', lip:'Lips', glottis:'Glottis'};

// Join the tip, blade and body with separate curves. The contact markers sit
// on the contour itself, even when the blade is higher than both neighbours.
function tongueSurface({tip:[x,y], blade:[bx,by], crest:[cx,cy]}:MouthPose) {
  const slope=(by-y)*(cy-by)>0 ? (cy-y)/(cx-x) : 0;
  const before=(bx-x)*.28, after=(cx-bx)*.28;
  return `M${x} ${y} C${x+before} ${y} ${bx-before} ${by-slope*before} ${bx} ${by}
    C${bx+after} ${by+slope*after} ${cx-after} ${cy} ${cx} ${cy}
    C${cx+(217-cx)*.68} ${cy} 216 ${cy+(153-cy)*.5} 215 156`;
}

function Target({at:[x,y]}:{at:Point}) {
  return <g transform={`translate(${x} ${y})`}>
    <circle r="8" fill="none" stroke="#103248" strokeWidth="3"/>
    <circle r="8" fill="none" stroke="#87dcff" strokeWidth="1.7"/>
    <circle r="2.3" fill="#bceeff"/>
  </g>;
}

function AirStream({nasal,pose,time}:{nasal:boolean;pose:MouthPose;time:number}) {
  const y=pose.tip[0]<70 ? 109 : (anatomy.lips[1]+pose.lip[1])/2;
  const endY=nasal ? 79 : y;
  const streamStart=Math.min(pose.lip[0]+8,pose.tip[0]-8,55);
  return <g data-airflow={nasal?'nasal':'oral'} fill="none" stroke="#76efd8" strokeWidth="2.3" strokeLinecap="round">
    <path d={nasal ? 'M224 166 Q232 65 214 54 C171 22 93 29 61 55 Q40 75 11 79' :
      `M${streamStart} ${y} H10`} strokeDasharray="5 5" strokeDashoffset={-time/32}/>
    <path d={`M16 ${endY-5} L8 ${endY} l8 5`} strokeLinejoin="round"/>
  </g>;
}

function SideView({pose,step,air,time}:{pose:MouthPose;step:MotionStep;air:string;time:number}) {
  const id=useId();
  const {tip:[tx,ty],lip:[lx,ly],jaw,round,velum}=pose;
  const upperX=anatomy.lips[0]-12*round+3*pose.spread;
  const surface=tongueSurface(pose);
  const labelY=Math.max(pose.crest[1]*.45+84,pose.crest[1]+24);
  const base=jaw+27;
  const dental=Math.max(0,(82-tx)/24);
  const lipEdge=lx-Math.max(0,lx-50)*1.2;
  // Thin the underside as the tip advances over the lower teeth.
  const underside=`C${tx+4+41*dental} ${base} ${tx-13+39*dental} ${ty+1+12*dental} ${tx+20*dental} ${ty+9*dental}
    Q${tx-10*dental} ${ty+5*dental} ${tx} ${ty}`;
  const tongue=`${surface} Q215 170 206 183 Q187 ${base+6} 139 ${base}
    ${underside}Z`;
  const focus=step.target==='glottis' ? null : pose[step.target];
  return <svg className="mouth-section" viewBox="0 0 260 206" aria-hidden="true">
    <defs>
      <linearGradient id={id+'-muscle'} x2="0" y2="1">
        <stop stopColor="#f59891"/><stop offset="1" stopColor="#a34256"/>
      </linearGradient>
      <linearGradient id={id+'-tissue'} x2="0" y2="1">
        <stop stopColor="#556979"/><stop offset="1" stopColor="#354653"/>
      </linearGradient>
      <clipPath id={id+'-clip'}><path d={tongue}/></clipPath>
    </defs>
    {/* Profile, nasal passage, hard palate and pharyngeal wall. */}
    <path d={`M61 5Q53 15 45 37 Q40 51 17 65 Q9 75 24 78 L40 81 L43 93
      L61 93 L73 93 Q85 78 ${anatomy.ridge} C105 78 109 68 ${anatomy.behindRidge} C128 68 144 51 181 61
      L181 48 Q119 34 66 65 Q53 74 27 76 Q46 70 60 50 C95 9 216 8 230 65
      Q233 111 232 196 H247 Q251 86 242 57 Q224 5 142 5`}
      fill={`url(#${id}-tissue)`} stroke="#a8bfcb" strokeWidth="1.45" strokeLinejoin="round"/>
    <path d="M23 73Q30 68 37 72 M68 57Q95 29 138 33 M90 52Q114 39 143 42" fill="none" stroke="#839ba9" strokeWidth="2.3" strokeLinecap="round"/>
    <path data-articulator="velum" d={`M181 48 Q197 51 208 ${54+11*velum}
      Q218 ${57+22*velum} ${232-16*velum} ${54+32*velum}
      q4 6 0 11 C${220-4*velum} ${69+16*velum} 211 69 ${anatomy.softPalate} Q190 69 181 61Z`}
      fill="#c58983" stroke="#ffcbac" strokeWidth="1.4"/>
    <path d={`M59 91L74 89L72 104Q70 106 ${anatomy.incisor}H64Z`} fill="#fff1d7" stroke="#dac6aa"/>
    <path data-articulator="upper lip" d={`M43 89 Q${upperX-4} 87 ${upperX-7} 97 Q${upperX-9} 104 ${upperX} 104 Q${upperX+9} 101 61 99 L59 92Z`}
      fill="#ca7477" stroke="#f7b7a9" strokeWidth="1.3"/>
    {/* The mandible, lower incisor and lip move independently. */}
    <path data-articulator="jaw" d={`M${lipEdge} ${ly+8} Q68 ${jaw+9} 83 ${jaw+6}
      Q113 ${base-5} 159 ${base-7} Q200 ${base-5} 215 170 L203 195
      Q160 ${base+23} 98 ${base+23} Q55 ${base+22} 53 ${jaw+22}
      Q53 ${ly+15} ${lipEdge} ${ly+8}Z`} fill={`url(#${id}-tissue)`} stroke="#a8bfcb" strokeWidth="1.5"/>
    <path d={`M71 ${jaw+12} l-5 -12 q4 -2 9 0 l3 12Z`} fill="#fff1d7" stroke="#dac6aa"/>
    <path data-articulator="lower lip" d={`M${lx} ${ly} Q${lx+5} ${ly} 74 ${jaw+10}
      Q56 ${jaw+21} ${lipEdge-4} ${ly+12} Q${lipEdge-13} ${ly+3} ${lx} ${ly}Z`}
      fill="#ce7779" stroke="#f7b7a9" strokeWidth="1.3"/>
    <path data-articulator="tongue" d={tongue} fill={`url(#${id}-muscle)`} stroke="#ffb6a5" strokeWidth="1.8"/>
    <g clipPath={`url(#${id}-clip)`} fill="none">
      <path d={surface} transform="translate(-3 8)" stroke="#913f50" strokeWidth="1.5" opacity=".55"/>
      <path d={surface} transform="translate(-9 17)" stroke="#ffb29e" strokeWidth="1.2" opacity=".38"/>
    </g>
    <g className="mouth-label">
      <g className="mouth-detail">
        <text x="9" y="34">Teeth</text>
        <path d="M34 38L65 97" className="motion-leader"/>
        <text x="188" y="36">Soft palate</text>
        <path d="M211 40L206 64" className="motion-leader"/>
        <text x="103" y="200">Jaw</text>
        <path d={`M114 188V${base+12}`} className="motion-leader"/>
      </g>
      <text x="126" y="19">Hard palate</text>
      <path d="M157 23L153 56" className="motion-leader"/>
      <text x={pose.crest[0]*.45+82} y={labelY} textAnchor="middle">Tongue</text>
      <text x="10" y="187">Lips</text>
      <path d={`M29 174 L${lipEdge-4} ${ly+8}`} className="motion-leader"/>
    </g>
    {air && air!=='Air held' && <AirStream nasal={air==='Nasal airflow'} pose={pose} time={time}/>}
    {focus && <Target at={focus}/>}
    {step.symbol==='w' && <Target at={pose.crest}/>}
  </svg>;
}

function FrontLips({pose,lateral}:{pose:MouthPose;lateral:boolean}) {
  const id=useId();
  const {lip:[lx,ly],tip,round,spread}=pose;
  const tooth=Math.max(0,(lx-50)/16);
  const dental=Math.max(0,(78-tip[0])/20);
  const half=30+6*spread-17*round;
  const gap=(ly-anatomy.lips[1])*.34+6*tooth+round*5;
  const corners=half+6;
  const height=gap+8+round*2;
  const aperture=`M${-half} 0 C${-half*.65} ${-gap*1.32} ${half*.65} ${-gap*1.32} ${half} 0
    C${half*.65} ${gap*1.32} ${-half*.65} ${gap*1.32} ${-half} 0Z`;
  return <svg viewBox="-50 -30 100 60" data-articulator="front lips" aria-hidden="true">
    <defs><clipPath id={id}><path d={aperture}/></clipPath></defs>
    <path d={`M${-corners} 0 Q${-half*.5} ${-height*1.45} 0 ${-height*.83}
      Q${half*.5} ${-height*1.45} ${corners} 0 Q0 ${height*2.16} ${-corners} 0Z`}
      fill="#cd767a" stroke="#f5b0a2" strokeWidth="1.3"/>
    <path d={aperture} fill="#261923" stroke="#5e2f43" strokeWidth="1.55"/>
    {gap>0 && <g clipPath={`url(#${id})`}>
      <g opacity={1-round}><path d={`M-27 -17H27V${-gap*.6+10*tooth} Q0 ${-gap*.4+11*tooth} -27 ${-gap*.6+10*tooth}Z`} fill="#ffeed6"/>
      <path d={`M-25 17V${gap*.75} Q0 ${gap*.38} 25 ${gap*.75}V17Z`} fill="#e8d6bf"/>
      <path d={`M0 -17 V${-gap*.5+11*tooth} M-12 -17 V${-gap*.6+10*tooth} M12 -17 V${-gap*.6+10*tooth}`} stroke="#d8c1a8" strokeWidth=".8"/></g>
      {(dental>0 || lateral) && <ellipse cy={lateral?0:gap*(1-dental)} rx={lateral?11:13*dental} ry={lateral?7:5} fill="#f28e8b"/>}
    </g>}
    {lateral && <path d="M-18 -6v14m-4 -4 4 4 4 -4 M18 -6v14m-4 -4 4 4 4 -4" fill="none" stroke="#76efd8" strokeWidth="2"/>}
  </svg>;
}

function VocalFolds({pose,time,focus}:{pose:MouthPose;time:number;focus:boolean}) {
  // Deliberately slow the vibration so it is visible on a teaching timeline.
  const vibrate=pose.foldGap<.2;
  const gap=pose.foldGap*16+(vibrate ? 1.5*Math.sin(time/55) : 0);
  return <svg viewBox="-50 -21 100 42" data-articulator="vocal folds" aria-hidden="true">
    <ellipse rx="24" ry="19" fill="#482f39" stroke={focus?'#87dcff':'#b88b83'} strokeWidth={focus?2.5:1.25}/>
    {[-1,1].map(side=><g key={side} transform={`scale(${side} 1)`}>
      <path d={`M0 -14 Q${gap} -2 ${gap} 11 Q${gap+6} 15 20 1 Q14 -14 0 -14`} fill="#e49581"/>
      <path d={`M0 -14 Q${gap} -2 ${gap} 11`} stroke="#ffe4b0" strokeWidth="3" strokeLinecap="round" fill="none"/>
      {vibrate && <path d="M29 -7q5 7 0 14 M34 -10q7 10 0 20" stroke="#f9c381" strokeWidth="2" fill="none"/>}
    </g>)}
  </svg>;
}

export function MouthDiagram({word,step,pose,time=0,positioning=false,description}:Props) {
  const air=positioning ? '' : airflowFor(step,pose);
  const voice=positioning?'Moving':step.voiced?'Voiced':'Voiceless';
  const lips=pose.lip[1]<=anatomy.lips[1]+.5?'Closed':pose.lip[0]>60?'Lip to teeth':pose.round>.75?'Rounded':
    pose.round>.25?'Light rounding':pose.spread>.4?'Spread':pose.jaw>130?'Open':'Relaxed';
  const focus=step.symbol==='w'?'Lips + tongue back':step.target==='crest' && step.model.kind==='consonant' ?
    (step.model.place==='palatal'?'Tongue front':'Tongue back') : focusNames[step.target];
  const label=description ?? `Side view of tongue and lips forming ${word}, phase /${step.symbol}/.`;
  return <div className="mouth-figure" role="img" aria-label={`${label} ${focus}. Lips: ${lips}. ${voice}. ${air || 'Moving into place'}.`}>
    <SideView pose={pose} step={step} air={air} time={time}/>
    <div className="mouth-insets">
      <div>Lips · front<FrontLips pose={pose} lateral={air==='Side airflow'}/><strong>{lips}</strong></div>
      <div>Vocal folds<VocalFolds pose={pose} time={time} focus={step.target==='glottis'}/><strong>{voice}</strong></div>
    </div>
    <div className="mouth-key"><span>{focus}</span><span>{air || 'Positioning'}</span></div>
  </div>;
}
