import { useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDrive, Loader2, Sparkles } from 'lucide-react';
import { apiClient, ApiError } from '../api/client';
import type { StorageOptimizeResponseDTO, StorageSummaryDTO } from '../api/types';
import { Switch } from './ui/Switch';
import { ConfirmDialog } from './ui/ConfirmDialog';

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${bytes} B`;
}

function formatOptimizeMessage(result: StorageOptimizeResponseDTO): string {
  const parts = [
    `Freed ${formatBytes(result.bytes_freed)}. Original videos kept.`,
    `Removed ${result.compacted_videos} playback copies, ${result.removed_temp_files} temporary files and ${result.removed_orphan_files} unlinked files.`,
  ];
  if (result.removed_tts_files) parts.push(`Cleared ${result.removed_tts_files} cached voice files.`);
  if (result.removed_db_backups) parts.push(`Removed ${result.removed_db_backups} database backups.`);
  if (result.generated_thumbnails) parts.push(`Generated ${result.generated_thumbnails} thumbnails.`);
  if (result.skipped_playback_copies) {
    parts.push(`Kept ${result.skipped_playback_copies} playback ${result.skipped_playback_copies === 1 ? 'copy' : 'copies'}.`);
  }
  parts.push(...result.skip_reasons);
  return parts.join(' ');
}

// Ignore WAL and model cache changes. Only re-confirm changes to the selected categories.
function inventory(data: StorageSummaryDTO, backups: boolean, tts: boolean) {
  return [
    data.playback_copies_bytes, data.playback_copy_count, data.temp_files_bytes,
    data.temp_file_count, data.orphan_media_count, data.orphan_media_bytes,
    ...(backups ? [data.db_backups_bytes, data.db_backups_count] : []),
    ...(tts ? [data.tts_cache_bytes, data.tts_cache_count] : []),
  ].join('/');
}

interface SegmentBarProps {
  data: StorageSummaryDTO;
}

function StorageBar({ data }: SegmentBarProps) {
  if (data.total_bytes <= 0) return null;
  const segments = [
    { key: 'videos', label: 'Videos', bytes: data.videos_bytes, color: 'bg-accent' },
    { key: 'models', label: 'Speech models', bytes: data.models_bytes, color: 'bg-sky-400/70' },
    { key: 'copies', label: 'Playback copies and temporary or unlinked files', bytes: data.playback_copies_bytes + data.temp_files_bytes + data.orphan_media_bytes, color: 'bg-amber-400' },
    { key: 'tts', label: 'TTS cache', bytes: data.tts_cache_bytes, color: 'bg-emerald-400/80' },
    { key: 'db', label: 'Database and backups', bytes: data.database_bytes + data.db_backups_bytes, color: 'bg-slate-400' },
  ].filter(s => s.bytes > 0);

  return (
    <div
      className="flex h-2 w-full overflow-hidden rounded-full bg-background border border-border-subtle"
      role="img"
      aria-label={`Storage usage breakdown: ${formatBytes(data.total_bytes)} total`}
    >
      {segments.map(seg => (
        <div
          key={seg.key}
          className={seg.color}
          style={{ width: `${Math.max(1.5, (seg.bytes / data.total_bytes) * 100)}%` }}
          title={`${seg.label}: ${formatBytes(seg.bytes)}`}
        />
      ))}
    </div>
  );
}

export function StorageControls() {
  const queryClient = useQueryClient();
  const [clearTts, setClearTts] = useState(false);
  const [clearBackups, setClearBackups] = useState(false);
  const [preview, setPreview] = useState<StorageSummaryDTO | null>(null);
  const running = useRef(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['storage'],
    queryFn: () => apiClient.getStorage(),
    retry: false,
  });

  const optimize = useMutation({
    mutationFn: async (snapshot: StorageSummaryDTO) => {
      const latest = await apiClient.getStorage();
      if (inventory(latest, clearBackups, clearTts) !== inventory(snapshot, clearBackups, clearTts)) {
        queryClient.setQueryData(['storage'], latest);
        throw new Error('The files have changed. Check the new estimate and try again.');
      }
      return apiClient.optimizeStorage({
        compact_playback_copies: true,
        clean_temp_files: true,
        clean_orphan_media: true,
        clean_db_backups: clearBackups,
        clean_tts_cache: clearTts,
        vacuum_database: true,
        backfill_thumbnails: true,
      });
    },
    onSuccess: async (result) => {
      setErrorMessage('');
      setStatusMessage(formatOptimizeMessage(result));
      setClearBackups(false);
      setClearTts(false);
      queryClient.setQueryData(['storage'], result.summary);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['storage'] }),
        queryClient.invalidateQueries({ queryKey: ['videos'] }),
      ]);
    },
    onError: (err) => {
      setStatusMessage('');
      setErrorMessage(err instanceof ApiError && err.code === 'STORAGE_BUSY'
        ? 'An import or recording is still processing. Wait for it to finish, then try again.'
        : err instanceof Error ? err.message : 'Could not optimise storage. Try again.');
    },
    onSettled: () => {
      running.current = false;
      setPreview(null);
    },
  });

  const estimate = (summary: StorageSummaryDTO) => summary.reclaimable_bytes
    - (clearBackups ? 0 : summary.db_backups_bytes) + (clearTts ? summary.tts_cache_bytes : 0);
  const canOptimize = Boolean(data && !isError && estimate(data) > 0);

  return (
    <section
      aria-labelledby="storage-heading"
      className="p-5 rounded-panel bg-surface border border-border space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-accent" />
          <h2 id="storage-heading" className="font-semibold text-sm text-text-primary">
            Storage &amp; clean-up
          </h2>
        </div>
        {data && (
          <span
            className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
              canOptimize
                ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
                : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
            }`}
          >
            {canOptimize ? `Up to ${formatBytes(estimate(data))} estimated` : 'No savings selected'}
          </span>
        )}
      </div>

      {isLoading && <p className="text-xs text-text-secondary">Measuring local disk usage…</p>}

      {isError && (
        <div className="flex items-center justify-between gap-2 text-xs text-text-secondary">
          <span>Storage usage is temporarily unavailable.</span>
          <button type="button" className="quiet-button text-xs" onClick={() => void refetch()}>
            Retry
          </button>
        </div>
      )}

      {data && (
        <>
          <div className="space-y-1.5">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-text-secondary">Total managed space</span>
              <span className="font-mono font-semibold text-text-primary">{formatBytes(data.total_bytes)}</span>
            </div>
            <StorageBar data={data} />
          </div>

          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs pt-1">
            <div className="flex justify-between gap-2">
              <dt className="text-text-secondary">Library videos ({data.video_count})</dt>
              <dd className="font-mono text-text-primary">{formatBytes(data.videos_bytes)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-text-secondary">Playback copies ({data.playback_copy_count})</dt>
              <dd className={`font-mono ${data.playback_copies_bytes > 0 ? 'text-amber-300' : 'text-text-primary'}`}>
                {formatBytes(data.playback_copies_bytes)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-text-secondary">Temporary files ({data.temp_file_count})</dt>
              <dd className={`font-mono ${data.temp_files_bytes > 0 ? 'text-amber-300' : 'text-text-primary'}`}>
                {formatBytes(data.temp_files_bytes)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-text-secondary">TTS cache ({data.tts_cache_count})</dt>
              <dd className="font-mono text-text-primary">{formatBytes(data.tts_cache_bytes)}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-text-secondary">Database &amp; backups ({data.db_backups_count})</dt>
              <dd className={`font-mono ${data.db_backups_bytes > 0 ? 'text-amber-300' : 'text-text-primary'}`}>
                {formatBytes(data.database_bytes + data.db_backups_bytes)}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-text-secondary">Speech models ({data.cached_models.length})</dt>
              <dd className="font-mono text-text-primary">{formatBytes(data.models_bytes)}</dd>
            </div>
          </dl>

          {data.orphan_media_count > 0 && (
            <p className="text-[11px] text-amber-300">
              {data.orphan_media_count} unlinked media {data.orphan_media_count === 1 ? 'file' : 'files'} ({formatBytes(data.orphan_media_bytes)}) will be checked again before removal.
            </p>
          )}

          <p className="text-xs text-text-secondary leading-relaxed">
            Estimates include temporary and unlinked files. Original videos stay in your library.
            Playback copies needed for playback or in use may be kept. Actual savings can vary.
          </p>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle">
            {data.db_backups_count > 0 && <Switch
              checked={clearBackups}
              onChange={setClearBackups}
              label={`Also delete database backups (${formatBytes(data.db_backups_bytes)})`}
            />}
            <Switch
              checked={clearTts}
              onChange={setClearTts}
              label="Also clear cached TTS audio"
              className="text-xs text-text-secondary"
            />

            <button
              type="button"
              className="secondary-button"
              disabled={optimize.isPending || !canOptimize}
              onClick={() => { setErrorMessage(''); setStatusMessage(''); setPreview(data); }}
            >
              {optimize.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Checking files…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-accent" />
                  <span>Optimise storage</span>
                </>
              )}
            </button>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(preview)}
        title="Permanently remove files?"
        description={preview && <>
          Estimated savings of up to {formatBytes(estimate(preview))}. Remove unused temporary files,
          unlinked media and redundant playback copies. {clearTts && 'Cached voices will need to be downloaded again. '}
          {clearBackups ? `Delete ${preview.db_backups_count} database ${preview.db_backups_count === 1 ? 'backup' : 'backups'}. ` : 'Database backups will be kept. '}
          This cannot be undone.
        </>}
        confirmLabel={optimize.isPending ? 'Working…' : 'Remove files'}
        pending={optimize.isPending}
        onCancel={() => setPreview(null)}
        onConfirm={() => {
          if (running.current || !preview) return;
          running.current = true;
          optimize.mutate(preview);
        }}
      />
      {statusMessage && (
        <p role="status" className="text-xs text-emerald-300">
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p role="alert" className="text-xs text-danger">
          {errorMessage}
        </p>
      )}
    </section>
  );
}
