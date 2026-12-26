import { ReadingSettings } from '../components/ReadingSettings';
import { OpenWordAtlas } from '../components/phoneticsNavigation';
import { GrammarButton } from '../grammar/GrammarButton';
import React from 'react';
import { BackupControls } from '../components/BackupControls';
import { StorageControls } from '../components/StorageControls';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Server,
  Database,
  Mic,
  Sparkles,
  Repeat,
  Gauge,
  Key,
  Shield,
  RefreshCw,
  HelpCircle,
  FastForward,
  ChevronDown,
} from 'lucide-react';
import { apiClient } from '../api/client';
import { useSettingsStore } from '../stores/useSettingsStore';
import { ChoiceGroup } from '../components/ChoiceGroup';
import { Switch } from '../components/ui/Switch';

export interface SettingsPageProps {
  onBackToLibrary: () => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ onBackToLibrary }) => {
  const openLab = React.useContext(OpenWordAtlas);
  const {
    playbackSpeed,
    autoLoop,
    autoAdvance,
    setPlaybackSpeed,
    setAutoLoop,
    setAutoAdvance,
  } = useSettingsStore();

  const {
    data: health,
    isLoading: isHealthLoading,
    refetch: refetchHealth,
  } = useQuery({
    queryKey: ['health'],
    queryFn: () => apiClient.getHealth(),
    refetchInterval: 10000,
  });

  return (
    <div className="min-h-screen bg-background text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="border-b border-border bg-surface sticky top-0 z-30 w-full">
        <div className="max-w-screen-2xl mx-auto px-3 sm:px-6 min-h-14 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBackToLibrary}
              aria-label="Back to Library"
              className="flex items-center space-x-1.5 px-3 py-1.5 min-h-[38px] rounded-control text-xs font-semibold text-text-secondary hover:text-white bg-surface-raised border border-border/80 hover:border-border transition shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Library</span>
            </button>
            <div className="h-4 w-px bg-border shrink-0 hidden sm:block" />
            <h1 className="text-sm font-semibold text-white truncate">System Settings &amp; Health</h1>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {openLab && (
              <button
                type="button"
                className="quiet-button whitespace-nowrap text-xs sm:text-sm px-2.5 py-1.5 min-h-[38px] border border-border/70"
                onClick={() => openLab()}
              >
                Phonetics Lab
              </button>
            )}
            <span className="[&>button]:whitespace-nowrap [&>button]:text-xs [&>button]:sm:text-sm [&>button]:px-2.5 [&>button]:py-1.5 [&>button]:min-h-[38px] [&>button]:border [&>button]:border-border/70">
              <GrammarButton />
            </span>
            <button
              type="button"
              onClick={() => refetchHealth()}
              aria-label="Refresh health diagnostics"
              className="p-2 min-h-[38px] min-w-[38px] flex items-center justify-center rounded-control text-text-secondary hover:text-white bg-surface-raised border border-border transition shrink-0"
              title="Refresh system diagnostics"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Settings Content */}
      <main id="main-content" className="settings-workspace">
        <div className="settings-col-left space-y-4">
          {/* Section 1: Local User Preferences */}
          <section aria-labelledby="preferences-heading" className="p-5 rounded-panel bg-surface border border-border space-y-5">
            <div className="flex items-center space-x-2 border-b border-border/80 pb-3">
              <Gauge className="w-4 h-4 text-accent" />
              <h2 id="preferences-heading" className="text-xs font-bold uppercase tracking-wider text-text-primary">
                Study Preferences (Saved Locally)
              </h2>
            </div>

            <div className="space-y-5">
              {/* Default Playback Speed */}
              <fieldset className="space-y-2 border-0 p-0 m-0">
                <legend className="text-xs font-semibold text-white flex items-center space-x-2">
                  <Gauge className="w-3.5 h-3.5 text-accent" />
                  <span>Default Playback Speed</span>
                </legend>
                <p className="text-[11px] text-text-secondary">
                  Initial speed when starting segment playback
                </p>
                <div className="pt-1">
                  <ChoiceGroup
                    label="Default Playback Speed"
                    value={String(playbackSpeed)}
                    options={[0.5, 0.75, 1, 1.25, 1.5].map((speed) => ({
                      value: String(speed),
                      label: `${speed}x`,
                    }))}
                    onChange={(value) => setPlaybackSpeed(Number(value))}
                  />
                </div>
              </fieldset>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-border/60">
                {/* Auto-Loop Toggle */}
                <fieldset className="space-y-2 border-0 p-0 m-0">
                  <legend className="text-xs font-semibold text-white flex items-center space-x-2">
                    <Repeat className="w-3.5 h-3.5 text-accent" />
                    <span>Continuous Sentence Looping</span>
                  </legend>
                  <p className="text-[11px] text-text-secondary">
                    Automatically loop sentence audio until paused
                  </p>
                  <div className="pt-1">
                    <Switch
                      checked={autoLoop}
                      onChange={setAutoLoop}
                      label={autoLoop ? 'Auto-loop enabled' : 'Play once and pause'}
                      ariaLabel="Continuous Sentence Looping"
                    />
                  </div>
                </fieldset>

                {/* Auto-Advance Toggle */}
                <fieldset className="space-y-2 border-0 p-0 m-0">
                  <legend className="text-xs font-semibold text-white flex items-center space-x-2">
                    <FastForward className="w-3.5 h-3.5 text-accent" />
                    <span>Auto-advance after dictation</span>
                  </legend>
                  <p className="text-[11px] text-text-secondary">
                    Automatically play the next sentence after a correct answer
                  </p>
                  <div className="pt-1">
                    <Switch
                      checked={autoAdvance}
                      onChange={setAutoAdvance}
                      label={autoAdvance ? 'Auto-advance enabled' : 'Stay on current sentence'}
                      ariaLabel="Auto-advance after dictation"
                    />
                  </div>
                </fieldset>
              </div>
            </div>
          </section>
          <ReadingSettings/>

          <BackupControls />
          <StorageControls />
        </div>

        <div className="settings-col-right space-y-4">
          {/* Section 2: System Health & Hardware Diagnostics */}
          <section aria-labelledby="diagnostics-heading" className="space-y-3">
            <div className="flex items-center space-x-2">
              <Server className="w-4 h-4 text-accent" />
              <h2 id="diagnostics-heading" className="text-xs font-bold uppercase tracking-wider text-text-secondary">
                Local System Diagnostics &amp; Engine Status
              </h2>
            </div>

            {health && !health.ffmpeg_available && <p role="alert" className="text-sm text-amber-300">
              Install FFmpeg and ffprobe and restart the local server before importing videos. You can still use the text exercise.
            </p>}
            {health?.speech.state === 'unavailable' && <p role="alert" className="text-sm text-amber-300">
              Speech recognition is unavailable. Check the model cache and restart the server. Saved dictation is still available.
            </p>}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Backend Server */}
              <div className="p-4 rounded-panel bg-surface border border-border flex flex-col justify-between space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-text-secondary font-medium">Backend Server</span>
                  <Server className="w-4 h-4 text-slate-400" />
                </div>
                <div className="flex items-center space-x-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.status === 'ok' ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                  />
                  <span className="text-sm font-bold text-white capitalize">
                    {isHealthLoading ? 'Checking...' : health?.status || 'Offline'}
                  </span>
                </div>
                <span className="text-[11px] text-text-secondary">127.0.0.1:8000</span>
              </div>

              {/* Database */}
              <div className="p-4 rounded-panel bg-surface border border-border flex flex-col justify-between space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-text-secondary font-medium">SQLite Database</span>
                  <Database className="w-4 h-4 text-slate-400" />
                </div>
                <div className="flex items-center space-x-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.database === 'ok' ? 'bg-emerald-400' : 'bg-red-400'
                    }`}
                  />
                  <span className="text-sm font-bold text-white capitalize">
                    {isHealthLoading ? 'Checking...' : health?.database || 'Unreachable'}
                  </span>
                </div>
                <span className="text-[11px] text-text-secondary">WAL mode enabled</span>
              </div>

              {/* ASR Speech Engine */}
              <div className="p-4 rounded-panel bg-surface border border-border flex flex-col justify-between space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-text-secondary font-medium">Speech ASR Engine</span>
                  <Mic className="w-4 h-4 text-slate-400" />
                </div>
                <div className="flex items-center space-x-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.speech.state === 'ready'
                        ? 'bg-emerald-400'
                        : health?.speech.state === 'unloaded'
                        ? 'bg-blue-400'
                        : 'bg-amber-400'
                    }`}
                  />
                  <span className="text-sm font-bold text-white capitalize">
                    {health?.speech.state || 'Unloaded'}
                  </span>
                </div>
                <span className="text-[11px] text-text-secondary font-mono leading-snug break-words">
                  {health?.speech.gpu_name
                    ? `${health.speech.gpu_name} (CUDA)${
                        health.speech.free_vram_mb != null
                          ? ` · ${health.speech.free_vram_mb} MB free`
                          : ''
                      }`
                    : health?.speech.device
                    ? `${health.speech.device.toUpperCase()}`
                    : 'Lazy-loaded on first speech'}
                </span>
              </div>

              {/* Contextual Tutor */}
              <div className="p-4 rounded-panel bg-surface border border-border flex flex-col justify-between space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs text-text-secondary font-medium">AI Grammar Tutor</span>
                  <Sparkles className="w-4 h-4 text-slate-400" />
                </div>
                <div className="flex items-center space-x-2">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      health?.tutor.state === 'available'
                        ? 'bg-emerald-400'
                        : health?.tutor.enabled
                        ? 'bg-amber-400'
                        : 'bg-slate-500'
                    }`}
                  />
                  <span className="text-sm font-bold text-white capitalize">
                    {health?.tutor.state ?? (health?.tutor.enabled ? 'Configured' : 'Disabled')}
                  </span>
                </div>
                <span className="text-[11px] text-text-secondary font-mono">
                  {health?.tutor.provider
                    ? `${health.tutor.provider} (${health.tutor.provider === 'ollama' ? 'check server address' : 'cloud'})`
                    : 'Unconfigured'}
                </span>
              </div>
            </div>
          </section>

          {/* Section 3: AI Tutor Setup Instructions (Section 8.2 Security Guard: No frontend API key input!) */}
          <details className="settings-help">
            <summary>
              <span className="inline-flex items-center gap-2">
                <Key size={16} />
                <span>AI Grammar Tutor Configuration Guide</span>
              </span>
              <ChevronDown size={15} className="settings-chevron" />
            </summary>
            <div className="space-y-3 text-xs text-text-secondary leading-relaxed">
              <p className="text-xs text-text-secondary">
                Sentence explanations provide a plain-English paraphrase, contextual grammar notes and British pronunciation tips.
              </p>
              <p>
                To protect your credentials, <strong className="text-white">API keys are never entered in the web interface</strong> or exposed in client bundles. Choose Gemini or Ollama in the backend environment file.
              </p>

              <div className="p-4 rounded-control bg-background border border-border font-mono text-[11px] text-text-secondary break-all space-y-1">
                <p className="text-text-secondary"># In backend/.env:</p>
                <p className="text-accent">TUTOR_ENABLED=true</p>
                <p className="text-emerald-400">GEMINI_API_KEY=&lt;your API key&gt;</p>
                <p className="text-accent">TUTOR_PROVIDER=gemini</p>
                <p>For Ollama, use TUTOR_PROVIDER=ollama and verify that OLLAMA_BASE_URL points to this device before using private text.</p>
              </div>

              <div className="flex items-start space-x-2 text-[11px] text-slate-400 bg-surface-raised/50 p-3 rounded-control border border-border/60">
                <HelpCircle className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <p>
                  After updating <code className="text-white">backend/.env</code>, restart your backend server (<code className="text-white">uvicorn</code>) for the new key to take effect.
                </p>
              </div>
            </div>
          </details>

          {/* Section 4: Privacy & Offline Boundaries */}
          <section className="p-4 rounded-panel bg-surface-raised/40 border border-border/60 flex items-start space-x-3 text-xs text-text-secondary leading-relaxed">
            <Shield className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h3 className="font-semibold text-white">Local-only mode {health?.local_only == null ? '· status unknown' : health.local_only ? '· on' : '· off'}</h3>
              <p>Videos, dictation and speech recognition run locally. First use may need a model download.
                Online voices receive the selected text. A configured tutor may receive words and sentences you ask about.</p>
              <p>To block those requests and model downloads, set <code>LOCAL_ONLY=true</code> in <code>backend/.env</code> and restart the server.
                Cached materials remain available.</p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
};
