import {Fragment, useId, type ReactNode} from 'react';

const pairs = [
  ['station-point','station-inside'], ['on','onto'], ['across','through'], ['above','over'],
  ['since','for'], ['by','until'], ['during','while'], ['on-time','in-time'],
] as const;
const labels:Record<string,[string,string]> = {
  'station-point':['at the station','The station is the meeting point. The exact spot is open.'],
  'station-inside':['in the station','The person is inside the station walls.'],
  on:['on the platform','The case rests on the surface.'], onto:['onto the platform','The case moves and ends on the surface.'],
  across:['across the field','Follow the path from one side to the other.'], through:['through the wood','Follow the path inside the wood.'],
  above:['above the crate','The shelf is higher. There is a gap.'], over:['over the crate','The cloth covers the top.'],
  since:['since Monday','Monday fixes the start. The line reaches now.'], for:['for three days','The bracket measures the whole interval.'],
  by:['by Friday','Deliver once, at or before the deadline.'], until:['until Friday','The service continues up to the boundary.'],
  during:['during the hearing','A noun phrase names the event.'], while:['while the panel met','A clause names the same event.'],
  'on-time':['on time','Arriving at 09:00 matches the meeting time.'],
  'in-time':['in time to see the chair','Arriving at 08:45 catches the chair before they leave at 08:50.'],
};
const ink='#c6c3bb', accent='#e9bd7e', cool='#83bebc', surface='#343836';
function Sketch({name}:{name:string}) {
  const arrow = useId().replace(/:/g,'');
  function path(d:string, color=accent, tip=false) {
    return <path d={d} stroke={color} fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" markerEnd={tip?'url(#'+arrow+')':undefined}/>;
  }
  const dot=(x:number,y:number,color=accent)=><circle cx={x} cy={y} r="4" fill={color}/>;
  const label=(x:number,y:number,t:string)=><text x={x} y={y} textAnchor="middle" fill={ink} fontSize="10" fontFamily="system-ui">{t}</text>;
  const rail=path('M14 36 H157','#747971');
  let drawing:ReactNode;
  switch(name) {
    case 'station-point': case 'station-inside':
      drawing=<>{path('M8 7 H162 M8 12 H162','#62716e')}
        {[17,33,49,65,81,97,113,129,145].map(x=><path key={x} d={'M'+x+' 4 v11'} stroke="#62716e"/>)}
        <rect x="46" y="19" width="82" height="32" rx="2" fill={surface}/>
        {path('M80 51 H46 V19 H128 V51 H97',ink)}
        {path('M52 26 H67 M52 30 H67 M109 26 H123 M109 30 H123',cool)}
        {path('M81 56 H96 M81 60 H96','#697571')}
        {name==='station-point'?<rect x="40" y="15" width="94" height="41" rx="4" fill="none" stroke={accent} strokeDasharray="3 3"/>:dot(88,37)}
        {label(89,70,'Station')}</>; break;
    case 'on': case 'onto':
      drawing=<>{path('M82 43 H160 M85 43 V58 M157 43 V58',cool)}
        <rect x="111" y="27" width="19" height="15" rx="2" fill={accent}/>
        {name==='onto' && <><rect x="26" y="44" width="19" height="15" rx="2" fill="none" stroke={ink} strokeDasharray="3 2"/>{path('M42 40 Q67 2 107 27',accent,true)}</>}
        {label(120,71,'Platform')}</>; break;
    case 'across': case 'through':
      drawing=<><rect x="34" y="10" width="103" height="48" rx="6" stroke={cool} fill={surface}/>
        {name==='through' && [46,72,99,124].map(x=><g key={x} fill={cool}><path d={'M'+x+' 15 l-5 10 h10z'}/><path d={'M'+(x-1)+' 41 l-5 10 h10z'}/></g>)}
        {path(name==='across'?'M22 47 L146 19':'M22 37 Q55 31 77 36 T148 31',accent,true)}
        {label(85,71,name==='across'?'Field':'Wood')}</>; break;
    case 'above': case 'over':
      drawing=<><rect x="61" y="34" width="50" height="24" fill={surface} stroke={cool}/>
        {path(name==='above'?'M51 18 H120':'M48 49 Q56 48 59 34 Q61 29 69 30 L109 30 Q116 30 119 47',accent)}
        {label(86,71,'Crate')}</>; break;
    case 'on-time': case 'in-time':
      drawing=<>{rail}{path('M78 30 V42 M143 30 V42',ink)}
        {dot(name==='in-time'?37:143,36)}{label(37,21,'08:45')}{label(78,56,'08:50')}{label(143,21,'09:00')}
        {label(78,69,'Chair leaves')}{label(144,56,'Meeting')}</>; break;
    case 'since': case 'for':
      drawing=<>{rail}{path('M24 33 H149',cool)}{dot(24,33,name==='since'?accent:cool)}{dot(149,33,cool)}
        {name==='for'?<>{path('M24 23 V17 H149 V23')}{label(85,12,'3 days')}</>:label(26,18,'Start')}
        {label(28,58,'Monday')}{label(147,58,'Now')}</>; break;
    case 'by': case 'until':
      drawing=<>{rail}{path('M135 17 V50',ink)}
        {name==='by'?<>{path('M23 24 H130','#707874')}{dot(96,36)}{label(85,15,'One delivery')}</>:<>{path('M21 34 H134',cool)}{label(77,20,'Service open')}</>}
        {label(135,64,'Friday')}</>; break;
    default:
      drawing=<>{rail}<rect x="26" y="29" width="116" height="14" rx="5" fill={surface} stroke={cool}/>
        {dot(95,36)}{label(85,18,'Lights failed')}{label(85,62,name==='during'?'the hearing':'the panel met')}</>;
  }
  return <svg viewBox="0 0 172 76" aria-hidden="true"><defs><marker id={arrow} viewBox="0 0 6 6" refX="5" refY="3" markerWidth="5" markerHeight="5" orient="auto"><path d="M0 0 L6 3 L0 6z" fill={accent}/></marker></defs>{drawing}</svg>;
}
const quantities:Record<string,[string,string[]]> = {
  each:['Consider every visitor individually.',['A','B','C']],
  both:['The statement applies to two out of two.',['●','●']],
  either:['Choose one entrance. Both choices are available.',['A','or','B']],
  neither:['Zero of the two entrances are open.',['○','○']],
  'not-all':['One possible case. At least one door is unlocked.',['●','●','○','●']],
  none:['Zero lights came on in the whole set.',['○','○','○','○']],
};
const roles:Record<string,[string,string][]> = {
  look:[['The inspector','subject'],['looked','linking verb'],['tired','describes the inspector']],
  apply:[['We applied','applicants'],['to the council','organisation'],['for a grant','opportunity']],
  'turn off':[['Turn','verb'],['it','object'],['off','particle']],
  'look after':[['Look','verb'],['after','preposition'],['her','object']],
  'put up with':[['Put','verb'],['up','particle'],['with','preposition'],['it','object']],
};
export function PatternFigure({visual,word}:{visual:string;word:string}) {
  const pair = pairs.find(([a,b])=>a===visual || b===visual);
  if (pair) return <figure className="pattern-scenes" aria-label="Compare the two uses">{pair.map(id=>
    <div className="pattern-scene" key={id} data-selected={id===visual}><strong>{labels[id][0]}</strong><Sketch name={id}/><p>{labels[id][1]}</p></div>
  )}</figure>;
  if (quantities[visual]) {
    const [caption,items]=quantities[visual];
    return <figure className="pattern-roles"><div className="quantity-set" aria-hidden="true">{items.map((item,i)=><span key={i}>{item}</span>)}</div><figcaption>{caption}</figcaption></figure>;
  }
  const tokens=roles[visual==='placement'?word:visual];
  if(!tokens) return null;
  return <figure className="pattern-roles" aria-label="Sentence roles"><div>{tokens.map(([token,role],i)=>
    <Fragment key={token}>{i>0 && <span aria-hidden="true">→</span>}<div><strong>{token}</strong><small>{role}</small></div></Fragment>
  )}</div></figure>;
}
