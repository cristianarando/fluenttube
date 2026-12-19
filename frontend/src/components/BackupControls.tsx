import { useRef, useState } from 'react';
import { ChevronDown, Copy, Check, Download, Upload, RotateCcw } from 'lucide-react';
import { apiClient } from '../api/client';
import { ConfirmDialog } from './ui/ConfirmDialog';

const keys = { drafts:'fluenttube_study_drafts', preferences:'fluenttube_user_preferences' };
const RESTORE_CMD = 'python scripts/restore_backup.py BACKUP.zip NEW_FOLDER';

export function BackupControls() {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pendingRecord, setPendingRecord] = useState<Record<string, string | null> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  async function download() {
    setBusy(true);
    try {
      const blob = await apiClient.downloadBackup(localStorage.getItem(keys.drafts), localStorage.getItem(keys.preferences));
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'fluenttube-backup.zip';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      setMessage('Backup ready to download.');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Backup failed.');
    } finally {
      setBusy(false);
    }
  }

  async function restore(file?: File) {
    if (!file) return;
    try {
      const record = JSON.parse(await file.text());
      if (record.format !== 'fluenttube-browser-1') throw new Error('Select browser.json from a FluentTube backup.');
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
      setPendingRecord(record);
      setMessage('');
    } catch (err) {
      setMessage(err instanceof Error ? err.message : 'Could not restore drafts.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  }

  function applyRestore() {
    if (!pendingRecord) return;
    for (const [field, key] of Object.entries(keys)) {
      const value = pendingRecord[field];
      if (value === null || value === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    }
    setPendingRecord(null);
    window.location.reload();
  }

  async function copyCommand() {
    try {
      await navigator.clipboard?.writeText(RESTORE_CMD);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setMessage('Copy failed. Select the command manually.');
    }
  }

  return (
    <section className="rounded-panel bg-surface border border-border p-5 space-y-3">
      <h2 className="text-xs font-bold uppercase tracking-wider text-text-primary">Library backup</h2>
      <p className="text-xs text-text-secondary leading-relaxed">
        Download your library, saved videos, practice history and browser drafts together.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="secondary-button" disabled={busy} onClick={download}>
          <Download size={15} className="text-accent" />
          <span>{busy ? 'Preparing backup…' : 'Download backup'}</span>
        </button>
      </div>
      <details className="settings-help settings-help-nested">
        <summary>
          <span className="inline-flex items-center gap-2">
            <RotateCcw size={15} className="text-accent" />
            <span>Restore a backup</span>
          </span>
          <ChevronDown size={15} className="settings-chevron" />
        </summary>
        <div className="space-y-3 text-xs text-text-secondary leading-relaxed">
          <p>
            From the project folder, restore the ZIP into a new folder, set <code>DATABASE_URL</code> and <code>MEDIA_ROOT</code> to the restored <code>library.db</code> and media folder, then restart FluentTube.
          </p>
          <div className="flex items-center justify-between gap-2 rounded-control bg-background border border-border px-3 py-2 font-mono text-[11px] text-text-primary">
            <code className="overflow-x-auto">{RESTORE_CMD}</code>
            <button
              type="button"
              className="quiet-button p-1.5 shrink-0"
              aria-label="Copy restore command"
              onClick={() => void copyCommand()}
            >
              {copied ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              id="restore-browser-progress"
              type="file"
              accept=".json"
              aria-label="Restore browser progress"
              className="sr-only"
              onChange={e => void restore(e.target.files?.[0])}
            />
            <button
              type="button"
              className="secondary-button"
              onClick={() => fileRef.current?.click()}
            >
              <Upload size={14} />
              <span>Select browser.json</span>
            </button>
            <span className="text-[11px] text-text-muted">Restores drafts &amp; preferences in this browser.</span>
          </div>
        </div>
      </details>
      {message && <p role="status" className="text-xs text-text-secondary">{message}</p>}
      <ConfirmDialog
        open={Boolean(pendingRecord)}
        title="Replace browser drafts?"
        description="This will replace this browser’s saved dictation drafts and study preferences with the selected backup copy and reload the app."
        confirmLabel="Replace & reload"
        cancelLabel="Cancel"
        tone="accent"
        icon={<RotateCcw size={20} />}
        onCancel={() => setPendingRecord(null)}
        onConfirm={applyRestore}
      />
    </section>
  );
}
