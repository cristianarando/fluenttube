import { ReadingSettings } from '../src/components/ReadingSettings';
import { loadReading, defaults } from '../src/stores/useReading';
import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { SettingsPage } from '../src/pages/SettingsPage';
import { apiClient } from '../src/api/client';
import { useSettingsStore } from '../src/stores/useSettingsStore';

function renderWithClient(ui: React.ReactElement) {
  const testQueryClient = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
      },
    },
  });
  return render(
    <QueryClientProvider client={testQueryClient}>{ui}</QueryClientProvider>
  );
}

describe('SettingsPage Component', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useSettingsStore.getState().resetPreferences();
    vi.spyOn(apiClient, 'getStorage').mockResolvedValue({
      videos_bytes: 0,
      video_count: 0,
      playback_copies_bytes: 0,
      playback_copy_count: 0,
      temp_files_bytes: 0,
      temp_file_count: 0,
      orphan_media_bytes: 0,
      orphan_media_count: 0,
      tts_cache_bytes: 0,
      tts_cache_count: 0,
      database_bytes: 0,
      db_backups_bytes: 0,
      db_backups_count: 0,
      models_bytes: 0,
      cached_models: [],
      total_bytes: 0,
      reclaimable_bytes: 0,
    });
  });

  it('renders system health diagnostics from backend health API', async () => {
    vi.spyOn(apiClient, 'getHealth').mockResolvedValueOnce({
      status: 'ok',
      local_only: true,
      database: 'ok',
      ffmpeg_available: true,
      speech: {
        state: 'ready',
        device: 'cuda',
        model: 'small.en',
        compute_type: 'int8_float16',
        gpu_name: 'NVIDIA GeForce RTX 3050 Laptop GPU',
        free_vram_mb: 2800,
        last_error: null,
      },
      tutor: {
        enabled: true,
        provider: 'gemini',
      },
    });

    renderWithClient(<SettingsPage onBackToLibrary={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getByText(/Local System Diagnostics/i)).toBeInTheDocument();
      expect(screen.getByText(/NVIDIA GeForce RTX 3050 Laptop GPU \(CUDA\)/i)).toBeInTheDocument();
      expect(screen.getByText(/2800 MB free/i)).toBeInTheDocument();
      expect(screen.getByText(/gemini \(cloud\)/i)).toBeInTheDocument();
      expect(screen.getByText('WAL mode enabled')).toBeInTheDocument();
      expect(screen.getByText('Local-only mode · on')).toBeInTheDocument();
      expect(screen.getByText('LOCAL_ONLY=true')).toBeInTheDocument();
    });
  });

  it('allows changing playback speed and auto-advance and persists in settings store', () => {
    renderWithClient(<SettingsPage onBackToLibrary={vi.fn()} />);

    expect(useSettingsStore.getState().playbackSpeed).toBe(1.0);
    expect(useSettingsStore.getState().autoAdvance).toBe(false);

    fireEvent.click(screen.getByRole('radio', { name: '0.5x' }));
    expect(useSettingsStore.getState().playbackSpeed).toBe(0.5);

    fireEvent.click(screen.getByRole('radio', { name: '0.75x' }));
    expect(useSettingsStore.getState().playbackSpeed).toBe(0.75);

    fireEvent.click(screen.getByRole('radio', { name: '1.25x' }));
    expect(useSettingsStore.getState().playbackSpeed).toBe(1.25);

    fireEvent.click(screen.getByRole('radio', { name: '1.5x' }));
    expect(useSettingsStore.getState().playbackSpeed).toBe(1.5);

    const autoAdvanceSwitch = screen.getByRole('switch', { name: /Auto-advance after dictation/i });
    fireEvent.click(autoAdvanceSwitch);
    expect(useSettingsStore.getState().autoAdvance).toBe(true);
  });

  it('shows the fixed sentence explanation format', () => {
    renderWithClient(<SettingsPage onBackToLibrary={vi.fn()} />);
    expect(screen.queryByLabelText(/Tutor Explanation Language/i)).toBeNull();
    expect(screen.getByText(/Sentence explanations provide a plain-English paraphrase/i)).toBeInTheDocument();
  });

  it('renders configuration guide and does NOT render any password or secret key inputs', () => {
    const { container } = renderWithClient(<SettingsPage onBackToLibrary={vi.fn()} />);

    expect(screen.getByText(/AI Grammar Tutor Configuration Guide/i)).toBeInTheDocument();
    expect(screen.getByText(/API keys are never entered in the web interface/i)).toBeInTheDocument();

    // Verify zero password or secret inputs exist (Section 8.2 security rule)
    const passwordInputs = container.querySelectorAll('input[type="password"]');
    expect(passwordInputs.length).toBe(0);

    const textInputs = container.querySelectorAll('input[type="text"]');
    expect(textInputs.length).toBe(0);
  });

  it('navigates back to library when Library button is clicked', () => {
    const handleBack = vi.fn();
    renderWithClient(<SettingsPage onBackToLibrary={handleBack} />);

    const backBtn = screen.getByRole('button', { name: /Back to Library/i });
    fireEvent.click(backBtn);

    expect(handleBack).toHaveBeenCalledTimes(1);
  });
});

it('persists reading adjustments separately and rejects malformed options',()=>{
  render(<ReadingSettings/>);
  fireEvent.click(screen.getByText('Large'));
  fireEvent.click(screen.getByText('High contrast'));
  fireEvent.click(screen.getByText('Wider word spacing'));
  fireEvent.click(screen.getByText('Subtitles for completed or revealed sentences'));
  expect(loadReading()).toEqual({size:'large',contrast:true,spacing:true,subtitles:true});
  fireEvent.click(screen.getByText('Reset reading settings'));
  expect(loadReading()).toEqual(defaults);
  localStorage.setItem('fluenttube.reading','{"size":"no","spacing":"yes","contrast":5}');
  expect(loadReading()).toEqual(defaults);
  localStorage.removeItem('fluenttube.reading');
});
