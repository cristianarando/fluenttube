import { useRef, useState } from 'react';
import { X } from 'lucide-react';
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
  return <><button type="button" className="quiet-button" disabled={disabled} onClick={()=>{setValue(segment.text);setError('');dialog.current?.showModal();}}>Correct transcript</button>
    <dialog
      ref={dialog}
      aria-labelledby="transcript-editor-title"
      className="edit-dialog"
      onCancel={event=>{if(saving)event.preventDefault();}}
      onMouseDown={event=>{if(event.target===event.currentTarget && !saving)dialog.current?.close();}}
    >
      <div className="flex items-center justify-between gap-3 border-b border-border/80 pb-3 mb-3">
        <h2 id="transcript-editor-title" className="text-lg font-semibold">Correct transcript</h2>
        <button type="button" className="quiet-button p-1.5" aria-label="Close transcript editor" disabled={saving} onClick={()=>dialog.current?.close()}>
          <X size={16} />
        </button>
      </div>
      <p className="text-xs text-text-secondary mb-3 leading-relaxed">Edit the reference for future practice. Earlier attempts keep their original wording. This sentence will be ready for a fresh dictation.</p>
      <label className="block text-xs font-semibold text-text-primary space-y-1.5">
        <span>Sentence</span>
        <textarea aria-label="Sentence" className="w-full p-2.5 border border-border rounded-control bg-background text-sm text-text-primary focus:border-accent" rows={3} maxLength={2000} value={value} onChange={event=>setValue(event.target.value)}/>
      </label>
      {error && <p role="alert" className="mt-2 text-xs text-danger">{error}</p>}
      <div className="flex justify-end gap-2 mt-4">
        <button type="button" className="secondary-button" disabled={saving} onClick={()=>dialog.current?.close()}>Cancel</button>
        <button type="button" className="primary-button" disabled={saving || !value.trim() || value.trim()===segment.text} onClick={save}>{saving?'Saving…':'Save correction'}</button>
      </div>
    </dialog></>;
}
