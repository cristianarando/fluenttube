import { useDialogFocus } from '../hooks/useDialogFocus';
import { ConfirmDialog } from './ui/ConfirmDialog';
import React, { useState, useEffect, useRef } from 'react';
import { X, Loader2, AlertCircle, CheckCircle2, ArrowRight, RotateCcw, FileVideo, Upload, Trash2 } from 'lucide-react';
import { apiClient, ApiError } from '../api/client';
import { useJob } from '../hooks/useJob';
import { useQueryClient } from '@tanstack/react-query';

export interface VideoLoaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (videoId: number) => void;
  initialJobId?: string | null;
}

const STAGE_LABELS: Record<string, string> = {
  recovering: 'Restoring your saved video...',
  loading_model: 'Preparing speech recognition...',
  transcribing: 'Turning the audio into practice sentences...',
  segmenting: 'Segmenting practice sentences...',
  saving: 'Saving your practice...',
  done: 'Completed!',
};

function importFailure(code: string, message: string) {
  if (code === 'FFMPEG_UNAVAILABLE') {
    return { title: 'Media tools unavailable', message: 'Install FFmpeg and ffprobe, restart the local server and try again.' };
  }
  if (code === 'MODEL_UNAVAILABLE' || code === 'MODEL_NOT_CACHED') {
    return { title: 'Speech model unavailable', message: 'Check the model cache in Settings. If the model is missing, complete the one-time download before continuing this import.' };
  }
  if (code === 'LOCAL_MEDIA_NOT_FOUND') {
    return { title: 'Saved video missing', message: 'Restore the saved copy from a backup or import the original file again.' };
  }
  if (code === 'JOB_INTERRUPTED') {
    return { title: 'Processing was interrupted', message: 'The local app restarted before processing finished. Your previous practice progress is still saved.' };
  }

  return { title: 'Import Failed', message: message || 'The video could not be imported. Please try again.' };
}

export const VideoLoaderModal: React.FC<VideoLoaderModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialJobId = null,
}) => {
  const queryClient = useQueryClient();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [activeJobId, setActiveJobId] = useState<string | null>(initialJobId);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const isModalOpenRef = useRef(isOpen);

  useEffect(() => {
    isModalOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    if (initialJobId) {
      setActiveJobId(initialJobId);
    }
  }, [initialJobId]);

  useEffect(() => {
    if (isOpen && !activeJobId) {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [isOpen, activeJobId]);

  // Hook for polling background job
  const { job, error: jobError, refetch: retryJob } = useJob(activeJobId, {
    enabled: Boolean(activeJobId),
    onSucceeded: (result) => {
      localStorage.removeItem('fluenttube_pending_job_id');
      queryClient.invalidateQueries({ queryKey: ['videos'] });
      queryClient.invalidateQueries({ queryKey: ['imports'] });
      const videoId = result?.video_id as number | undefined;
      // If modal was closed by user, do not force unwanted navigation
      if (isModalOpenRef.current && videoId) {
        onSuccess(videoId);
        handleClose();
      }
      setActiveJobId(null);
    },
    onFailed: (_error, failedJob) => {
      queryClient.invalidateQueries({ queryKey: ['imports'] });
      if (failedJob.kind === 'local_ingest' && failedJob.error?.details?.can_resume !== false) localStorage.setItem('fluenttube_pending_job_id', failedJob.id);
      else {
        localStorage.removeItem('fluenttube_pending_job_id');
        if (failedJob.kind !== 'local_ingest') setActiveJobId(null);
      }
    },
  });

  const handleClose = () => {
    setSubmitError(null);
    setIsSubmitting(false);
    setSelectedFile(null);
    setIsDragging(false);
    setConfirmDiscard(false);
    onClose();
  };
  useDialogFocus(dialogRef, isOpen && !confirmDiscard, handleClose, inputRef);
  useEffect(() => {
    if ((jobError as {statusCode?: number} | null)?.statusCode === 404) {
      if (localStorage.getItem('fluenttube_pending_job_id') === activeJobId) localStorage.removeItem('fluenttube_pending_job_id');
      setActiveJobId(null);
      setSubmitError('This saved import is no longer available. Choose another file.');
    }
  }, [jobError, activeJobId]);

  const handleReset = () => {
    localStorage.removeItem('fluenttube_pending_job_id');
    setActiveJobId(null);
    setSubmitError(null);
  };

  const startLocalImport = async () => {
    if (isSubmitting) return;
    if (!selectedFile) { setSubmitError('Choose an MP4 or WebM video first.'); return; }
    if (!/\.(mp4|webm)$/i.test(selectedFile.name)) { setSubmitError('Choose an MP4 or WebM video.'); return; }
    if (selectedFile.size > 250 * 1024 * 1024) { setSubmitError('Choose a video smaller than 250 MB.'); return; }
    if (!selectedFile.size) { setSubmitError('This file is empty. Choose another video.'); return; }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const response = await apiClient.uploadVideo(selectedFile);
      if (response.job_id) {
        setActiveJobId(response.job_id);
        queryClient.invalidateQueries({queryKey:['imports']});
        localStorage.setItem('fluenttube_pending_job_id', response.job_id);
        setSelectedFile(null);
      }
    } catch (error) {
      setSubmitError(error instanceof ApiError ? importFailure(error.code, error.message).message
        : error instanceof Error ? error.message : 'The video file could not be imported. Try again.');
    } finally { setIsSubmitting(false); }
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    void startLocalImport();
  };
  const resumeLocalImport = async () => {
    if (!activeJobId || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const resumed = await apiClient.resumeLocalJob(activeJobId);
      queryClient.setQueryData(['job', resumed.id], resumed);
      queryClient.invalidateQueries({queryKey:['imports']});
      localStorage.setItem('fluenttube_pending_job_id', resumed.id);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'The saved import could not be continued.');
    } finally { setIsSubmitting(false); }
  };
  const acceptCandidateFile = (file?: File | null) => {
    if (!file) {
      setSelectedFile(null);
      return;
    }
    if (!/\.(mp4|webm)$/i.test(file.name) && !/^video\/(mp4|webm)$/i.test(file.type)) {
      setSubmitError('Choose an MP4 or WebM video.');
      return;
    }
    setSelectedFile(file);
    setSubmitError(null);
  };

  async function confirmDiscardImport() {
    if (!activeJobId) return;
    setConfirmDiscard(false);
    setIsSubmitting(true);
    try {
      await apiClient.discardImport(activeJobId);
      handleReset();
      await queryClient.invalidateQueries({queryKey: ['imports']});
    } catch (error) { setSubmitError(error instanceof Error ? error.message : 'Could not discard import.'); }
    finally { setIsSubmitting(false); }
  }
  function discardImport() {
    if (!activeJobId) return;
    setConfirmDiscard(true);
  }
  const failed = job?.status === 'failed';
  const canResumeLocal = failed && job?.kind === 'local_ingest' && job?.error?.details?.can_resume !== false;
  const failure = importFailure(job?.error?.code ?? '', job?.error?.message ?? '');

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div ref={dialogRef} className="relative w-full max-w-lg bg-surface border border-border rounded-panel shadow-2xl p-6 text-text-primary max-h-[90dvh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 pb-4 border-b border-border-subtle">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-control bg-accent/10 text-accent">
              <FileVideo className="w-5 h-5" />
            </div>
            <h2 id="modal-title" className="text-lg font-semibold text-white">
              {failed ? 'Let’s get you back to practising' : activeJobId ? 'Processing Video' : 'Import a video file'}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Close modal"
            className="p-1.5 shrink-0 text-text-secondary hover:text-white rounded-control hover:bg-surface-raised transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content */}
        <div className="py-5">
          {!activeJobId ? (
            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div
                onDragEnter={(event) => { event.preventDefault(); if (!isSubmitting) setIsDragging(true); }}
                onDragOver={(event) => { event.preventDefault(); if (!isSubmitting) setIsDragging(true); }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) setIsDragging(false);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  setIsDragging(false);
                  if (isSubmitting) return;
                  acceptCandidateFile(event.dataTransfer.files?.[0]);
                }}
                className={`rounded-xl border border-dashed p-5 space-y-3 transition-colors ${
                  isDragging
                    ? 'dropzone-active border-accent bg-accent/15'
                    : 'border-accent/40 bg-accent/5'
                }`}
              >
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-lg bg-accent/10 text-accent shrink-0">
                    <Upload className="w-4 h-4" />
                  </div>
                  <div className="space-y-1 min-w-0 flex-1">
                    <label htmlFor="local-video-file" className="block font-semibold text-sm cursor-pointer">
                      Choose a video file
                    </label>
                    <p className="text-xs text-text-secondary">
                      Drag &amp; drop here, or browse. MP4 (H.264) or WebM · Up to 250 MB and 60 minutes · English speech
                    </p>
                  </div>
                </div>
                <input
                  ref={inputRef}
                  id="local-video-file"
                  type="file"
                  accept=".mp4,.webm,video/mp4,video/webm"
                  disabled={isSubmitting}
                  onChange={event => {
                    setSelectedFile(event.target.files?.[0] ?? null);
                    setSubmitError(null);
                  }}
                  className="block w-full text-sm text-text-secondary file:mr-3 file:rounded-lg file:border-0 file:bg-surface-raised file:px-3 file:py-2 file:text-white file:font-medium hover:file:bg-border/60 file:cursor-pointer cursor-pointer"
                />
                {selectedFile && (
                  <div className="flex items-center justify-between gap-2 rounded-lg bg-background/80 border border-accent/30 px-3 py-2 text-xs">
                    <span className="text-accent break-words min-w-0">
                      {selectedFile.name} · {(selectedFile.size / 1024 / 1024).toFixed(1)} MB
                    </span>
                    <button
                      type="button"
                      className="quiet-button p-1 text-text-secondary hover:text-danger shrink-0"
                      aria-label="Remove selected file"
                      onClick={() => {
                        setSelectedFile(null);
                        if (inputRef.current) inputRef.current.value = '';
                      }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                <p className="text-xs text-text-secondary">
                  Use a video you have permission to process. Speech recognition runs locally. First use may require a model download.
                </p>
              </div>
              {submitError && (
                <div role="alert" className="flex items-start space-x-2.5 p-3 rounded-xl bg-red-950/40 border border-red-800/50 text-xs text-red-300">
                  <AlertCircle className="w-4 h-4 text-red-400 mt-0.5 shrink-0" />
                  <div className="flex-1">
                    <p className="font-medium">{submitError}</p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end space-x-3 pt-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="secondary-button"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="primary-button"
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Copying your video…</span>
                    </>
                  ) : (
                    <>
                      <span>Import file</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          ) : (
            /* Progress view for active background job */
            <div className="space-y-5" aria-live="polite">
              {jobError && <div role="alert" className="rounded-xl border border-danger/30 bg-danger/10 p-4 text-sm space-y-3"><p>We couldn’t check this import. Try reconnecting, or return to the import form.</p><div className="flex flex-wrap gap-2"><button className="secondary-button" onClick={() => retryJob()}>Retry connection</button><button className="quiet-button" onClick={handleReset}>Back to import</button></div></div>}
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-text-secondary">Import status</span>
                <span
                  className={`text-xs px-2.5 py-1 rounded-full font-semibold uppercase tracking-wider ${
                    job?.status === 'succeeded'
                      ? 'bg-success/10 text-success border border-success/30'
                      : job?.status === 'failed'
                      ? 'bg-danger/10 text-danger border border-danger/30'
                      : 'bg-accent/10 text-accent border border-accent/30 animate-pulse'
                  }`}
                >
                  {failed ? 'Needs attention' : job?.status === 'running' ? 'Preparing' : job?.status === 'succeeded' ? 'Ready' : 'Waiting'}
                </span>
              </div>

              {/* Progress bar */}
              {!failed && <div className="space-y-2">
                <div className="flex justify-between text-xs text-text-secondary">
                  <span>{job?.stage ? STAGE_LABELS[job.stage] || job.stage : 'Preparing task...'}</span>
                  <span className="font-mono text-text-secondary">
                    {job?.progress !== null && job?.progress !== undefined
                      ? `${Math.round(job.progress * 100)}%`
                      : '...'}
                  </span>
                </div>
                <div className="w-full h-2.5 bg-surface-raised rounded-full overflow-hidden">
                  <div
                    className="h-full bg-accent rounded-full transition-all duration-300"
                    style={{
                      width: `${
                        job?.progress !== null && job?.progress !== undefined
                          ? Math.max(5, Math.round(job.progress * 100))
                          : 15
                      }%`,
                    }}
                  />
                </div>
              </div>}

              {/* Job Error */}
              {job?.status === 'failed' && (
                <div role="alert" className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/30 text-sm text-text-secondary space-y-3">
                  <div className="flex items-center space-x-2 font-semibold text-red-400">
                    <AlertCircle className="w-4 h-4" />
                    <span>{failure.title}</span>
                  </div>
                  <p className="pl-6">
                    {failure.message}
                  </p>
                  <p className="pl-6 text-xs">Your library and previous progress are safe.</p>
                  <div className="flex flex-wrap gap-2 pt-2">
                    {canResumeLocal && <button className="primary-button" disabled={isSubmitting} onClick={() => { void resumeLocalImport(); }}><RotateCcw size={15} />{isSubmitting ? 'Continuing…' : 'Continue import'}</button>}
                  </div>
                  <button className="quiet-button" disabled={isSubmitting} onClick={discardImport}>Discard import</button>
                  {submitError && <p className="text-danger">{submitError}</p>}
                </div>
              )}

              {/* Success */}
              {job?.status === 'succeeded' && (
                <div className="flex items-center space-x-2.5 p-3 rounded-xl bg-emerald-950/40 border border-emerald-800/50 text-xs text-emerald-300">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>Transcription and practice sentences saved! Loading study view...</span>
                </div>
              )}

              <div className="flex items-center justify-between pt-2 border-t border-border-subtle">
                <p className="text-xs text-text-muted">
                  {canResumeLocal ? 'Your file is saved on this computer. Completed parts will not be transcribed again.' : failed ? 'You can return to your library and practise with another video.' : 'You can close this window. The process will continue in the background.'}
                </p>
                {job?.status === 'failed' ? (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="px-4 py-2 text-xs font-semibold text-white bg-slate-700 hover:bg-slate-600 rounded-xl transition"
                  >
                    Try Another Video
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleClose}
                    className="px-4 py-2 text-xs font-medium text-slate-400 hover:text-white rounded-xl transition"
                  >
                    Close Modal
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirmDiscard}
        title="Discard this import?"
        description="The saved video copy and its transcription progress will be permanently removed."
        confirmLabel="Discard import"
        cancelLabel="Keep waiting"
        tone="danger"
        icon={<Trash2 size={20} />}
        onCancel={() => setConfirmDiscard(false)}
        onConfirm={() => void confirmDiscardImport()}
      />
    </div>
  );
};
