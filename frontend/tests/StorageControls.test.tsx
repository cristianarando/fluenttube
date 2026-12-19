import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderWithQueryClient } from './testUtils';
import { StorageControls } from '../src/components/StorageControls';
import { apiClient } from '../src/api/client';
import type { StorageSummaryDTO } from '../src/api/types';

const sampleSummary: StorageSummaryDTO = {
  videos_bytes: 100 * 1024 * 1024,
  video_count: 2,
  playback_copies_bytes: 80 * 1024 * 1024,
  playback_copy_count: 1,
  temp_files_bytes: 3 * 1024 * 1024,
  temp_file_count: 4,
  orphan_media_bytes: 0,
  orphan_media_count: 0,
  tts_cache_bytes: 2 * 1024 * 1024,
  tts_cache_count: 5,
  database_bytes: 1 * 1024 * 1024,
  db_backups_bytes: 512 * 1024,
  db_backups_count: 1,
  models_bytes: 400 * 1024 * 1024,
  cached_models: [{ name: 'Systran/faster-whisper-small.en', bytes: 400 * 1024 * 1024, active: true }],
  total_bytes: 586.5 * 1024 * 1024,
  reclaimable_bytes: 83.5 * 1024 * 1024,
};

describe('StorageControls Component', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('displays storage breakdown and runs optimization when clicked', async () => {
    vi.spyOn(apiClient, 'getStorage').mockResolvedValue(sampleSummary);
    const optimizeSpy = vi.spyOn(apiClient, 'optimizeStorage').mockResolvedValue({
      bytes_freed: 83.5 * 1024 * 1024,
      compacted_videos: 1,
      removed_temp_files: 4,
      removed_orphan_files: 0,
      removed_db_backups: 1,
      removed_tts_files: 0,
      generated_thumbnails: 2,
      summary: {
        ...sampleSummary,
        playback_copies_bytes: 0,
        playback_copy_count: 0,
        temp_files_bytes: 0,
        temp_file_count: 0,
        db_backups_bytes: 0,
        db_backups_count: 0,
        reclaimable_bytes: 0,
      },
    });

    renderWithQueryClient(<StorageControls />);

    expect(await screen.findByText('83.5 MB reclaimable')).toBeInTheDocument();
    expect(screen.getByText('Library videos (2)')).toBeInTheDocument();
    expect(screen.getByText('Duplicate playback (1)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /optimize storage/i }));

    await waitFor(() => {
      expect(optimizeSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          compact_playback_copies: true,
          clean_temp_files: true,
          clean_tts_cache: false,
        })
      );
    });
    expect(await screen.findByRole('status')).toHaveTextContent('Freed 83.5 MB');
  });

  it('passes clean_tts_cache when toggle is enabled and shows errors gracefully', async () => {
    vi.spyOn(apiClient, 'getStorage').mockResolvedValue({
      ...sampleSummary,
      playback_copies_bytes: 0,
      playback_copy_count: 0,
      temp_files_bytes: 0,
      temp_file_count: 0,
      db_backups_bytes: 0,
      db_backups_count: 0,
      reclaimable_bytes: 0,
    });
    const optimizeSpy = vi.spyOn(apiClient, 'optimizeStorage').mockRejectedValue(new Error('Storage busy'));

    renderWithQueryClient(<StorageControls />);
    expect(await screen.findByText('Optimized')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: /optimize storage/i });
    expect(button).toBeDisabled();

    fireEvent.click(screen.getByLabelText(/also clear cached tts audio/i));
    expect(button).toBeEnabled();
    fireEvent.click(button);

    await waitFor(() => {
      expect(optimizeSpy).toHaveBeenCalledWith(expect.objectContaining({ clean_tts_cache: true }));
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('Storage busy');
  });
});
