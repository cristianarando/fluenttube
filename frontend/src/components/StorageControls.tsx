import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HardDrive, Loader2, Sparkles } from 'lucide-react';
import { apiClient } from '../api/client';
import type { StorageSummaryDTO } from '../api/types';
import { Switch } from './ui/Switch';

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

function formatOptimizeMessage(bytesFreed: number, compactedVideos: number, generatedThumbnails: number): string {
  const parts: string[] = [];
  parts.push(bytesFreed > 0 ? `Freed ${formatBytes(bytesFreed)}` : 'Storage is already compact');
  if (compactedVideos > 0) {
    parts.push(`compacted ${compactedVideos} video ${compactedVideos === 1 ? 'copy' : 'copies'}`);
  }
  if (generatedThumbnails > 0) {
    parts.push(`generated ${generatedThumbnails} ${generatedThumbnails === 1 ? 'thumbnail' : 'thumbnails'}`);
  }
  return parts.join(' · ') + '.';
}

interface SegmentBarProps {
  data: StorageSummaryDTO;
}

function StorageBar({ data }: SegmentBarProps) {
  if (data.total_bytes <= 0) return null;
  const segments = [
    { key: 'videos', label: 'Videos', bytes: data.videos_bytes, color: 'bg-accent' },
    { key: 'models', label: 'Speech models', bytes: data.models_bytes, color: 'bg-sky-400/70' },
    { key: 'reclaimable', label: 'Reclaimable', bytes: data.reclaimable_bytes, color: 'bg-amber-400' },
    { key: 'tts', label: 'TTS cache', bytes: data.tts_cache_bytes, color: 'bg-emerald-400/80' },
    { key: 'db', label: 'Database', bytes: data.database_bytes, color: 'bg-slate-400' },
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
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['storage'],
    queryFn: () => apiClient.getStorage(),
    retry: false,
  });

  const optimize = useMutation({
    mutationFn: () =>
      apiClient.optimizeStorage({
        compact_playback_copies: true,
        clean_temp_files: true,
        clean_orphan_media: true,
        clean_db_backups: true,
        clean_tts_cache: clearTts,
        vacuum_database: true,
        backfill_thumbnails: true,
      }),
    onSuccess: async (result) => {
      setErrorMessage('');
      setStatusMessage(
        formatOptimizeMessage(result.bytes_freed, result.compacted_videos, result.generated_thumbnails)
      );
      queryClient.setQueryData(['storage'], result.summary);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['storage'] }),
        queryClient.invalidateQueries({ queryKey: ['videos'] }),
      ]);
    },
    onError: (err) => {
      setStatusMessage('');
      setErrorMessage(err instanceof Error ? err.message : 'Could not optimize storage.');
    },
  });

  const canOptimize = Boolean(data && (data.reclaimable_bytes > 0 || (clearTts && data.tts_cache_bytes > 0)));

  return (
    <section
      aria-labelledby="storage-heading"
      className="p-5 rounded-panel bg-surface border border-border space-y-3"
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <HardDrive className="w-4 h-4 text-accent" />
          <h2 id="storage-heading" className="font-semibold text-sm text-text-primary">
            Storage &amp; space optimization
          </h2>
        </div>
        {data && (
          <span
            className={`text-[11px] font-mono px-2 py-0.5 rounded-full border ${
              data.reclaimable_bytes > 0
                ? 'text-amber-300 bg-amber-500/10 border-amber-500/30'
                : 'text-emerald-300 bg-emerald-500/10 border-emerald-500/30'
            }`}
          >
            {data.reclaimable_bytes > 0
              ? `${formatBytes(data.reclaimable_bytes)} reclaimable`
              : 'Optimized'}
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
              <dt className="text-text-secondary">Duplicate playback ({data.playback_copy_count})</dt>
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
              {data.orphan_media_count} unlinked media {data.orphan_media_count === 1 ? 'file' : 'files'} ({formatBytes(data.orphan_media_bytes)}) can be safely removed.
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border-subtle">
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
              onClick={() => optimize.mutate()}
            >
              {optimize.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Optimizing…</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-accent" />
                  <span>Optimize storage</span>
                </>
              )}
            </button>
          </div>
        </>
      )}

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
