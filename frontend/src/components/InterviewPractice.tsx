import { useRef, useState } from 'react';
import { BriefcaseBusiness, Mic, Square } from 'lucide-react';
import { useRecorder } from '../hooks/useRecorder';
import { PracticeDialog } from './PracticeDialog';

function InterviewResponse({ text, onChange }: { text: string; onChange: (text: string) => void }) {
  const recorder = useRecorder();
  const response = useRef<HTMLTextAreaElement>(null);
  const [reflecting, setReflecting] = useState(false);
  const busy = ['requesting_permission', 'stopping'].includes(recorder.state);
  return <>
    <p className="eyebrow">B2 · Technical interview</p>
    <p>Think back to a project that went wrong. Use <strong>could have</strong> with a past participle to describe an option you had at the time.</p>
    <blockquote className="space-y-2 border-l-2 border-accent pl-4 text-base">
      <p>We <strong className="text-accent">could have caught</strong> the bug earlier.</p>
      <p>I <strong className="text-accent">could have explained</strong> the trade-off more clearly.</p>
    </blockquote>
    <label className="block font-medium">What could you have done differently on your project, and why?
      <textarea className="block w-full mt-2 p-3 rounded-control border font-normal" ref={response}
        rows={3} maxLength={2000} placeholder="Answer in your own words" value={text}
        onChange={event => { onChange(event.target.value); setReflecting(false); }}/>
    </label>
    <div className="flex flex-wrap gap-2">
      <button type="button" className="primary-button" disabled={!text.trim()}
        onClick={() => setReflecting(true)}>Check my response</button>
      <button type="button" className="secondary-button" disabled={busy}
        onClick={recorder.isRecording ? recorder.stopRecording : recorder.startRecording}>
        {recorder.isRecording ? <><Square size={15}/>Stop recording</> :
          <><Mic size={15}/>{recorder.audioUrl ? 'Record again' : 'Record my response'}</>}
      </button>
    </div>
    {reflecting && <div role="status" className="space-y-2">
      <p>Read your answer aloud. Did you name a specific action, use a past participle and explain how the outcome might have changed?</p>
      <button className="secondary-button" onClick={() => {
        setReflecting(false);
        response.current?.focus();
        response.current?.select();
      }}>Try again</button>
    </div>}
    {recorder.audioUrl && <audio aria-label="My interview response" className="w-full" controls src={recorder.audioUrl}/>}
    {recorder.errorMessage && <p role="alert" className="text-amber-300">{recorder.errorMessage} You can still practise in writing.</p>}
    <p className="text-xs leading-relaxed text-text-secondary">This is a self-check with no exam score. Recording is optional and lasts up to 30 seconds. Your recording stays in this tab until you close the exercise or record again.</p>
  </>;
}

export function InterviewPractice() {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  return <>
    <button className="secondary-button w-full" onClick={() => setOpen(true)}>
      <BriefcaseBusiness size={17}/> B2 interview practice
    </button>
    {open && <PracticeDialog title="Looking back on a project" onClose={() => setOpen(false)}>
      <InterviewResponse text={text} onChange={setText}/>
    </PracticeDialog>}
  </>;
}
