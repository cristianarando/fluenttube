import type { MotionStep, MouthPose } from './articulationMotion';

export function MouthDiagram({word,step,pose}:{word:string;step:MotionStep;pose:MouthPose}) {
  const {tip:[tx,ty],crest:[cx,cy],lip:[lx,ly],round,velum:v}=pose;
  const lipWidth=19-9*round;
  const lipGap=Math.max(.45,(ly-103)*.2);
  const tongue = 'M'+tx+' '+ty+' C'+(tx+16)+' '+(ty+6)+' '+(cx-16)+' '+cy+' '+cx+' '+cy+
    ' Q'+(cx+(222-cx)*.68)+' '+(cy+2)+' 222 143 L218 165 Q187 143 149 151 Q105 158 '+tx+' '+ty+'Z';
  const contacts = {lip:pose.lip,crest:pose.crest,tip:pose.tip,glottis:[270,143],
    blade:[(tx+cx)/2,(ty+cy)/2]};
  const contact=contacts[step.target];
  return (
    <svg viewBox="-18 12 348 177" role="img" aria-label={'Side view of tongue and lips forming '+word+', phase /'+step.symbol+'/. '+(step.voiced?'Voiced.':'Voiceless.')+' '+step.air}>
      <path d="M54 18Q42 27 37 45Q31 59 13 71Q5 78 16 83L35 85Q36 92 37 99L44 103L49 117Q45 128 56 147Q60 166 87 172Q121 178 146 184"
        fill="none" stroke="#ab9693" strokeWidth="2.2" strokeLinecap="round"/>
      <path d="M21 78Q28 75 33 79M39 90Q43 88 47 88" fill="none" stroke="#967e79" strokeWidth="2"/>
      <path d="M37 90Q47 86 52 68Q72 33 135 31Q209 25 232 60Q252 90 248 168L230 168Q236 118 215 78Q181 49 145 52Q115 56 98 83Q84 82 73 96L61 99Q51 100 44 103Q30 102 37 90Z" fill="#4b616b" stroke="#adc1c6" strokeWidth="1.4"/>
      <path d="M56 75Q88 39 151 40Q205 39 225 65Q183 46 147 48Q100 49 70 76Z" fill="#263a46"/>
      <path d="M39 95Q42 90 48 91Q55 95 62 98L56 101Q49 100 44 104Q39 103 37 101Z" fill="#c98b89" stroke="#e6b5a8"/>
      <path d="M61 97L76 94L72 108L65 109Z" fill="#efe8d6"/>
      <path d={'M'+lx+' '+ly+' Q65 '+(ly-1)+' 81 '+(ly+7)+' Q128 150 186 156 Q218 161 230 176 L214 185 Q184 165 137 166 Q90 165 58 '+(ly+19)+' Q37 '+(ly+10)+' '+lx+' '+ly+'Z'} fill="#926d71" stroke="#dea59d"/>
      <path data-articulator="velum" d={'M202 67Q216 70 224 '+(67+v*19)} fill="none" stroke="#c99e97" strokeWidth="5" strokeLinecap="round"/>
      <path data-articulator="tongue" d={tongue} fill="#ca8984" stroke="#ffd0bb" strokeWidth="1.7"/>
      <path d={'M'+(lx+20)+' '+(ly+3)+'l6 -7l4 1l-2 8Z'} fill="#f1ead8"/>
      <path d={'M'+(tx+10)+' '+(ty+7)+' Q'+cx+' '+(cy+8)+' 182 '+(cy+16)+' Q199 '+(cy+25)+' 204 138'} fill="none" stroke="#a9686a" strokeWidth="1.2"/>
      <path d="M165 52L206 33H253" className="motion-leader"/><text x="258" y="36" className="motion-label">Palate</text>
      <path d={'M'+(cx+19)+' '+(cy+12)+' L222 115H253'} className="motion-leader"/><text x="258" y="119" className="motion-label">Tongue</text>
      <path d={'M'+lx+' '+(ly+3)+' L15 141H0'} className="motion-leader"/><text x="-7" y="154" className="motion-label">Lips</text>
      {v>.1 && <g opacity={v} fill="none" stroke="#8fdbdd" strokeWidth="1.7">
        <path d="M231 145Q244 80 210 61Q136 32 50 70L27 76" strokeDasharray="4 3"/><path d="M33 71L26 76L34 77"/>
      </g>}
      <g transform="translate(289 72)" aria-hidden="true">
        <text textAnchor="middle" y="-13" className="motion-label">Lips · front</text>
        <ellipse rx={lipWidth+4} ry={lipGap+4} fill="#c88d86"/>
        <ellipse rx={lipWidth} ry={lipGap} fill="#15252a" stroke="#efbaac" strokeWidth=".8"/>
        {step.target==='lip' && step.symbol.match(/^[fv]$/) && <path d="M-15 -3H15L13 1H-13Z" fill="#efe8d6"/>}
      </g>
      <g transform="translate(257 144)">
        <g data-articulator="vocal folds" transform="translate(13 -1)" stroke="#edc285" strokeWidth="2" fill="none" strokeLinecap="round">
          <path d={'M0 -8Q'+(-1-pose.foldGap*8)+' 0 '+(-1-pose.foldGap*9)+' 6'}/>
          <path d={'M0 -8Q'+(1+pose.foldGap*8)+' 0 '+(1+pose.foldGap*9)+' 6'}/>
        </g>
        <text x="22" y="2" className="motion-label">Vocal folds</text>
        <text x="0" y="15" className="motion-label">{step.voiced?'Voiced':'Voiceless'}</text>
        {step.air && <text y="30" className="motion-label">{step.air}</text>}
      </g>
      {step.symbol==='w' && <circle cx={cx} cy={cy} r="3" fill="#9ee5fa"/>}
      <circle cx={contact[0]} cy={contact[1]} r="3.6" fill="#9ee5fa"/>
    </svg>
  );
}
