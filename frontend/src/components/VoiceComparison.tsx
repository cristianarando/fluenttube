import { useEffect, useRef, useState } from 'react';
import type { UseRecorderReturn } from '../hooks/useRecorder';
import type { ProsodyResult } from '../api/types';
import { request, phoneticsAudioUrl } from '../api/client';
import { ProsodyPanel } from './ProsodyPanel';
import { Mic, Square } from 'lucide-react';
import { AudioClip } from './AudioClip';
import { MicrophoneControls } from './MicrophoneControls';

type Result = ProsodyResult & {recording: NonNullable<ProsodyResult['recording']> & {rms_dbfs:number}};
export function VoiceComparison({recorder,lessonId,word}:{recorder:UseRecorderReturn;lessonId:string;word:string}) {
  const [result,setResult] = useState<Result>();
  const [showResult,setShowResult] = useState(false);
  const [pending,setPending] = useState(false);
  const [error,setError] = useState('');
  const version = useRef(0);
  useEffect(()=>{version.current++;setResult(undefined);setPending(false);setError('');return ()=>{version.current++;};},[recorder.audioBlob,lessonId]);
  async function analyze() {
    if (!recorder.audioBlob || pending) return;
    const token = version.current;
    setPending(true);setError('');
    const body = new FormData();
    body.append('audio_file',recorder.audioBlob,'recording.webm');
    try { const value = await request<Result>('/phonetics/voice/'+lessonId,{method:'POST',body});
      if (token===version.current) { setResult(value); setShowResult(true); }
    } catch(e) {if(token===version.current)setError(e instanceof Error ? e.message : 'Could not analyse recording. Please try again.');}
    finally {if(token===version.current)setPending(false);}
  }
  const recording = ['requesting_permission','recording','stopping'].includes(recorder.state);
  return <section className="voice-compare" aria-label="Voice comparison">
    <div className="panel-title"><h3>{result && showResult ? 'Compare your take' : 'Your pronunciation'}</h3>
      {result && <button className="quiet-button" onClick={()=>setShowResult(!showResult)}>{showResult ? 'Back to practice' : 'View comparison'}</button>}</div>
    {!(result && showResult) && <p>Say “{word}” once, then listen back.</p>}
    <div className="recorder-row">
      <button className="primary-button" disabled={pending || ['requesting_permission','stopping'].includes(recorder.state)} onClick={recorder.isRecording ? recorder.stopRecording : recorder.startRecording}>
        {recorder.isRecording ? <Square size={15}/> : <Mic size={16}/>}
        {recorder.isRecording ? 'Stop recording' : recorder.audioUrl ? 'Record again' : 'Record my voice'}</button>
      <MicrophoneControls recorder={recorder}/>
    </div>
    {recorder.errorMessage && <p role="alert">{recorder.errorMessage}</p>}
    {recorder.audioUrl && <><div className="compare-audio"><AudioClip disabled={recording} label="Reference example" src={phoneticsAudioUrl('/audio/'+lessonId)}/>
      <AudioClip disabled={recording} label="Your recording" src={recorder.audioUrl}/></div>
      {!result && <button className="secondary-button" disabled={pending || recording} onClick={analyze}>{pending ? 'Analysing…' : 'Analyse and compare with example'}</button>}</>}
    {error && <p role="alert">{error}</p>}
    {result && showResult && <>{result.recording.rms_dbfs < -45 ? <p role="status">The recording level is very low. Move closer to the microphone and try again.</p> :
        (result.recording.clipped_ratio || 0) >= .01 && <p role="status">Lower your input gain or step back and record again.</p>}
      <ProsodyPanel result={result}/></>}
  </section>;
}
