import { useRef, useState } from 'react';
import { apiClient } from '../api/client';
import type { SegmentDTO, VideoDetailDTO } from '../api/types';

export function TranscriptEditor({segment,disabled,onSave}: {segment:SegmentDTO;disabled:boolean;onSave:(video:VideoDetailDTO)=>void}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [value,setValue]=useState('');
  const [error,setError]=useState('');
  const [saving,setSaving]=useState(false);
  async function save() {
    setSaving(true); setError('');
    try {
      const video=await apiClient.correctTranscript(segment.id,segment.text,value.trim());
      dialog.current?.close(); onSave(video);
    } catch (err) { setError(err instanceof Error ? err.message : 'Could not save the correction.'); }
    finally { setSaving(false); }
  }
  return <><button className="quiet-button" disabled={disabled} onClick={()=>{setValue(segment.text);setError('');dialog.current?.showModal();}}>Correct transcript</button>
    <dialog ref={dialog} aria-labelledby="transcript-editor-title" className="edit-dialog" onCancel={event=>{if(saving)event.preventDefault();}}>
      <h2 id="transcript-editor-title" className="text-lg font-semibold">Correct transcript</h2>
      <p className="text-sm my-2">Edit the reference for future practice. Earlier attempts keep their original wording. This sentence will be ready for a fresh dictation.</p>
      <label>Sentence<textarea className="w-full p-2 border border-border rounded" rows={3} maxLength={2000} value={value} onChange={event=>setValue(event.target.value)}/></label>
      {error && <p role="alert">{error}</p>}
      <div className="flex justify-end gap-2 mt-2"><button className="quiet-button" disabled={saving} onClick={()=>dialog.current?.close()}>Cancel</button>
        <button className="primary-button" disabled={saving || !value.trim() || value.trim()===segment.text} onClick={save}>{saving?'Saving…':'Save correction'}</button></div>
    </dialog></>;
}
