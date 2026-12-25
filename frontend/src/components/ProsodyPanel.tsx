import { useState } from 'react';
import type { AcousticFeatures, ProsodyResult } from '../api/types';
import { ChoiceGroup } from './ChoiceGroup';

type Measure = 'pitch' | 'sound';
function hasPitch(f: AcousticFeatures) {
  return f.status === 'estimated' && f.pitch_range_semitones != null && f.pitch_semitones.some(v => v != null);
}
function pitchScale(features: AcousticFeatures[]) {
  const values = features.flatMap(f => f.pitch_semitones.flatMap(v => v === null ? [] : [Math.abs(v)]));
  return Math.max(2, Math.ceil(Math.max(0, ...values) / 2) * 2);
}

function Trace({features: f, label, measure, scale}: {features: AcousticFeatures; label:string; measure:Measure; scale:number}) {
  const pitch = measure === 'pitch';
  const duration = f.duration_seconds;
  const envelope = f.energy_rms ?? [];
  const peak = Math.max(.0001, ...envelope);
  const colour = label === 'Your recording' ? '#f3b675' : '#77c5ff';
  const paths: string[] = [];
  let line = '';
  f.pitch_semitones.forEach((value, i) => {
    if (value == null || !Number.isFinite(f.pitch_times_seconds[i])) {
      if (line) paths.push(line);
      line = ''; return;
    }
    const x = 100 * f.pitch_times_seconds[i] / duration;
    line += (line ? ' L' : 'M') + x.toFixed(2) + ' ' + (32 - 28 * value / scale).toFixed(2);
  });
  if (line) paths.push(line);
  const canDraw = pitch ? hasPitch(f) : peak > .0001 && envelope.length > 0;
  const axis = pitch ? ['+' + scale, '0', '−' + scale] : ['Loud', '', 'Quiet'];
  const activity = f.activity_window;
  // Retain time within the original take while bringing short words into view.
  const zoom = activity && activity.end_seconds - activity.start_seconds < duration * .65;
  const start = zoom ? Math.max(0, activity.start_seconds-.10) : 0;
  const end = zoom ? Math.min(duration, activity.end_seconds+.10) : duration;
  const viewBox = [100*start/duration, 0, 100*(end-start)/duration, 64].join(' ');
  const paused = f.pauses.reduce((s,p) => s+p.end_seconds-p.start_seconds, 0);
  return <figure className="signal-chart">
    <figcaption><strong>{label}</strong><span>{pitch ? 'Pitch' : 'Sound level'} · {duration.toFixed(2)} s</span></figcaption>
    {canDraw && <div className="signal-plot"><div className="signal-scale" aria-hidden="true">{axis.map((s,i)=><span key={i}>{s}</span>)}</div>
      <svg viewBox={viewBox} preserveAspectRatio="none" role="img" aria-label={label + (pitch ? ' relative pitch in semitones over time' : ' relative sound level over time')}>
        {activity && <rect x={100*activity.start_seconds/duration} width={100*(activity.end_seconds-activity.start_seconds)/duration} y={0} height={64} fill={colour} opacity=".07"/>}
        {[4,32,60].map(y=><path key={y} d={'M0 '+y+'H100'} stroke="var(--color-border)" strokeDasharray="3 4" vectorEffect="non-scaling-stroke"/>)}
        {pitch ? paths.map((d,i)=><path key={i} d={d} stroke={colour} fill="none" strokeWidth="2.3" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>) :
          envelope.map((v,i)=><rect key={i} x={100*i/envelope.length} width={80/envelope.length} y={60-54*v/peak} height={54*v/peak} fill={colour}/>)}
      </svg><div className="signal-time"><span>{start ? start.toFixed(2) : 0} s</span><span>{end.toFixed(2)} s</span></div></div>}
    <small>{pitch && hasPitch(f) ? 'Pitch range · '+f.pitch_range_semitones!.toFixed(1)+' semitones' :
      f.rms_dbfs !== undefined && f.rms_dbfs < -70 ? 'Little or no sound detected' :
      [activity ? 'Sound span · '+(activity.end_seconds-activity.start_seconds).toFixed(2)+' s' : undefined, paused>0 ? 'Internal pauses · '+paused.toFixed(2)+' s' : undefined].filter(Boolean).join(' / ') || 'No internal pauses detected' }</small>
  </figure>;
}

export function Contour({ features, label }: { features: AcousticFeatures; label: string }) {
  return <Trace features={features} label={label} measure={hasPitch(features) ? 'pitch' : 'sound'} scale={pitchScale([features])}/>;
}

export function ProsodyPanel({result}: {result:ProsodyResult}) {
  const [view,setView] = useState<Measure | null>(null);
  const {reference, recording} = result;
  if (!reference || !recording) return <p role="status">Listen to both takes. Acoustic measurements could not be recovered for this attempt.</p>;
  const both = hasPitch(reference) && hasPitch(recording);
  const anyPitch = hasPitch(reference) || hasPitch(recording);
  const measure = anyPitch ? view ?? (both ? 'pitch' : 'sound') : 'sound';
  const which = !hasPitch(reference) && !hasPitch(recording) ? 'Both clips have' : !hasPitch(reference) ? 'The example has' : 'Your recording has';
  const clipped = [reference,recording].some(f => (f.clipped_ratio ?? 0) >= .01);
  const reason = clipped ? 'The signal clips at peak volume.' : which+' too little steady voicing to compare pitch.';
  const scale = pitchScale([reference,recording]);
  return <section className="prosody-panel" aria-label="Prosody comparison">
    <div className="panel-title"><h3>{measure==='pitch' ? 'Voice pitch' : 'Timing & sound'}</h3>
      {anyPitch && <ChoiceGroup<Measure> label="Acoustic measure" value={measure} onChange={setView} options={[{value:'pitch',label:'Pitch'},{value:'sound',label:'Timing'}]}/>}</div>
    <p>{measure === 'pitch' ? (both ? '' : reason+' ') + 'Follow the rises and falls. Zero marks the median pitch of each clip. Gaps mark unvoiced intervals.' :
      (both ? '' : reason+' ') + (reference.energy_rms && recording.energy_rms ? 'Bars show loud and quiet moments within each clip. Shading marks its detected sound span.' : 'Compare the clip lengths and pauses.')}</p>
    <p>Use these traces to compare rhythm. They cannot grade your accent or identify individual sound errors.</p>
    <div className="signal-pair">{(measure==='sound' || hasPitch(reference)) && <Trace features={reference} label="Reference" measure={measure} scale={scale}/>}
      {(measure==='sound' || hasPitch(recording)) && <Trace features={recording} label="Your recording" measure={measure} scale={scale}/>}</div>
    {result.warning_codes.includes('LOW_TEXT_COVERAGE') && <p role="status">Practise the same sentence to compare its rhythm.</p>}
  </section>;
}
