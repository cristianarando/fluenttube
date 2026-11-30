import { useState } from 'react';
import { apiClient } from '../api/client';

const keys = { drafts:'fluenttube_study_drafts', preferences:'fluenttube_user_preferences' };
export function BackupControls() {
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  async function download() {
    setBusy(true);
    try {
      const blob=await apiClient.downloadBackup(localStorage.getItem(keys.drafts),localStorage.getItem(keys.preferences));
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a'); link.href=url; link.download='fluenttube-backup.zip'; link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),30000); setMessage('Backup ready to download.');
    } catch (err) {setMessage(err instanceof Error ? err.message : 'Backup failed.');}
    finally {setBusy(false);}
  }
  async function restore(file?:File) {
    if (!file) return;
    try {
      const record=JSON.parse(await file.text());
      if(record.format!=='fluenttube-browser-1') throw new Error('Select browser.json from a FluentTube backup.');
      if (record.drafts !== null) {
        const draft = JSON.parse(record.drafts)?.state;
        if (!draft || !draft.drafts || Array.isArray(draft.drafts) || typeof draft.drafts !== 'object' ||
          Object.entries(draft.drafts).some(([id, value]) => !/^\d+$/.test(id) || typeof value !== 'string') ||
          (draft.retryingSegmentId != null && !Number.isInteger(draft.retryingSegmentId)) ||
          (draft.resumeView != null && (typeof draft.resumeView.source !== 'string' ||
            !['listen','dictate','shadow'].includes(draft.resumeView.step) ||
            (draft.resumeView.segmentId != null && !Number.isInteger(draft.resumeView.segmentId))))) {
          throw new Error('This file contains invalid study progress.');
        }
        record.drafts = JSON.stringify({state:{drafts:draft.drafts, retryingSegmentId:draft.retryingSegmentId ?? null,
          resumeView:draft.resumeView}, version:0});
      }
      if (record.preferences !== null) {
        const prefs = JSON.parse(record.preferences);
        if (!prefs || Array.isArray(prefs) || typeof prefs !== 'object') throw new Error('Invalid preferences.');
      }
      if(!window.confirm('Replace this browser’s drafts and preferences with the saved copy?')) return;
      for(const [field,key] of Object.entries(keys)) {
        if(record[field]===null) localStorage.removeItem(key); else localStorage.setItem(key,record[field]);
      }
      window.location.reload();
    } catch (err) {setMessage(err instanceof Error ? err.message : 'Could not restore drafts.');}
  }
  return <section className="rounded-panel border border-border p-5 space-y-3"><h2 className="font-semibold">Library backup</h2>
    <p className="text-sm text-text-secondary">Download your library, saved videos, practice history and browser drafts together.</p>
    <button className="secondary-button" disabled={busy} onClick={download}>{busy?'Preparing backup…':'Download backup'}</button>
    <details><summary>Restore a backup</summary><p className="text-sm my-2">From the project folder, restore the ZIP into a new folder with <code>python scripts/restore_backup.py BACKUP.zip NEW_FOLDER</code>. Set DATABASE_URL and MEDIA_ROOT to the restored library.db and media folder, then restart FluentTube. Select its browser.json here to recover your drafts.</p>
      <input type="file" accept=".json" aria-label="Restore browser progress" onChange={e=>void restore(e.target.files?.[0])}/></details>
    {message && <p role="status">{message}</p>}</section>;
}
