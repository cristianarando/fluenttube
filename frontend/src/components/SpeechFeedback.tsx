import { AlertCircle, AlertTriangle, Check, Clock, Minus, X } from 'lucide-react';
import type { ShadowingResultDTO } from '../api/types';

export function SpeechFeedback({ result }: { result: ShadowingResultDTO | null }) {
  return (
    <div className="shadow-feedback space-y-3" aria-label="Evaluation details">
      <h4 className="text-xs font-semibold uppercase text-text-secondary">Evaluation</h4>
      {!result && <p className="text-sm text-text-secondary">Choose Evaluate speech to get feedback on this take.</p>}
      {result?.prosody && <p className="text-xs text-text-muted">Pitch relative to each voice median · shared scale, independent duration. Follow the rises and falls within your comfortable vocal range. Experimental analysis.</p>}
      {result && result.status && (
        <div
          role="region"
          aria-label="Speech evaluation feedback"
          className="p-4 rounded-control bg-background/60 border border-border/80 space-y-4"
        >
          {/* Unscorable State */}
          {result.status === 'unscorable' ? (
            <div
              role="alert"
              className="p-3.5 rounded-control bg-amber-500/10 border border-amber-500/30 space-y-1.5"
            >
              <div className="flex items-center space-x-2 text-amber-400 font-semibold text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Speech Unscorable</span>
              </div>
              <p className="text-xs text-text-secondary leading-relaxed">
                {result.warning_codes.includes('EMPTY_TARGET')
                  ? 'The transcript has no usable words. Correct the sentence before trying again.'
                  : result.warning_codes.includes('NOISE_ONLY')
                  ? 'Only noise was detected. Try again in a quieter place or check your microphone.'
                  : 'No clear speech was recognised. Check your recording level and try again.'}
              </p>
            </div>
          ) : (
            <>
              <p className="text-xs leading-relaxed text-text-secondary">
                This compares recognised words with the transcript. Recognition can be wrong.
                Your accent, individual sounds and English level are ungraded.
              </p>
              {/* Score Metrics Grid (Section 8.2 & 10.4) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Practice Score */}
                <div className="p-3 rounded-control bg-surface border border-border/80 text-center space-y-1">
                  <span className="text-[10px] font-mono text-text-secondary uppercase tracking-wider block font-semibold">
                    Practice score
                  </span>
                  <div className="text-2xl font-black font-mono text-accent">
                    {result.overall_score != null ? `${result.overall_score}%` : '—'}
                  </div>
                  <p className="text-[10px] text-text-secondary leading-tight">
                    {result.timing_similarity_score == null ? 'Word match only' : '70% word match + 30% duration'}
                  </p>
                </div>

                {/* Word Match */}
                <div className="p-3 rounded-control bg-surface border border-border/80 text-center space-y-1">
                  <span className="text-[10px] font-mono text-text-secondary uppercase tracking-wider block font-semibold">
                    Word match
                  </span>
                  <div className="text-2xl font-black font-mono text-emerald-400">
                    {result.word_match_score != null ? `${result.word_match_score}%` : '—'}
                  </div>
                  <p className="text-[10px] text-text-secondary leading-tight">
                    Missing, extra and changed words reduce the match
                  </p>
                </div>

                {/* Timing Similarity */}
                <div className="p-3 rounded-control bg-surface border border-border/80 text-center space-y-1">
                  <span className="text-[10px] font-mono text-text-secondary uppercase tracking-wider block font-semibold">
                    Timing similarity
                  </span>
                  <div className="text-2xl font-black font-mono text-sky-400">
                    {result.timing_similarity_score != null
                      ? `${result.timing_similarity_score}%`
                      : '—'}
                  </div>
                  <p className="text-[10px] text-text-secondary leading-tight">
                    Compares speech duration to reference
                  </p>
                </div>
              </div>

              {/* Warning Badges (if any) */}
              {result.warning_codes && result.warning_codes.length > 0 && (
                <div className="space-y-1">
                  {result.warning_codes.map((code) => {
                    if (code === 'AUTOMATIC_REFERENCE') {
                      return <p key={code} className="text-xs text-amber-300">The transcript was generated automatically. Listen again and use Correct transcript if it is inaccurate.</p>;
                    }
                    if (code === 'RECOGNITION_UNCERTAIN') {
                      return <p key={code} className="text-xs text-amber-300">Some words could not be recognised reliably. Compare both recordings before trying again.</p>;
                    }
                    if (code === 'TIMING_UNAVAILABLE') {
                      return (
                        <p key={code} className="text-[11px] text-amber-400/90 flex items-center space-x-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>Duration timing was unavailable for this attempt.</span>
                        </p>
                      );
                    }
                    if (code === 'COARSE_REFERENCE_TIMING') {
                      return (
                        <p key={code} className="text-[11px] text-slate-400 flex items-center space-x-1.5">
                          <Clock className="w-3.5 h-3.5 shrink-0" />
                          <span>Reference duration estimated from caption window (coarse timing).</span>
                        </p>
                      );
                    }
                    return null;
                  })}
                </div>
              )}

              {/* Word Status Badges (Section 10.4) */}
              <div className="space-y-2 pt-1">
                <span className="text-[11px] font-mono text-text-secondary uppercase tracking-wider block font-semibold">
                  Word Assessment
                </span>
                <div className="flex flex-wrap gap-2">
                  {result.alignment &&
                    result.alignment.map((token, idx) => {
                      let badgeClass = 'bg-slate-700/50 text-slate-400 border-slate-600/50';
                      let label = 'Missing';
                      let StatusIcon = Minus;
                      if (token.status === 'matched') {
                        badgeClass = 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30';
                        label = 'Recognised';
                        StatusIcon = Check;
                      } else if (token.status === 'uncertain') {
                        badgeClass = 'bg-amber-500/15 text-amber-400 border-amber-500/30';
                        label = 'Uncertain';
                        StatusIcon = AlertTriangle;
                      } else if (token.status === 'substituted') {
                        badgeClass = 'bg-rose-500/15 text-rose-400 border-rose-500/30';
                        label = 'Different';
                        StatusIcon = X;
                      } else if (token.status === 'omitted') {
                        badgeClass = 'bg-slate-700/40 text-slate-400 border-slate-600/40';
                        label = 'Missing';
                        StatusIcon = Minus;
                      }

                      return (
                        <span
                          key={`${token.display_index}-${idx}`}
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-semibold border ${badgeClass}`}
                          title={`${token.text}: ${label}${token.asr_confidence != null ? ` (${Math.round(token.asr_confidence * 100)}% conf)` : ''}`}
                        >
                          <StatusIcon className="w-3 h-3 shrink-0 opacity-80" aria-hidden="true" />
                          <span>{token.text}</span>
                          <span className="sr-only"> ({label})</span>
                        </span>
                      );
                    })}
                </div>

                {/* Word Status Legend (Section 8.2) */}
                <div className="flex items-center space-x-3 text-[10px] text-text-secondary font-mono pt-1 flex-wrap gap-y-1">
                  <span className="font-semibold text-slate-400">Legend:</span>
                  <span className="flex items-center space-x-1">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 inline-block" />
                    <span>Recognised</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <span className="w-2 h-2 rounded-full bg-amber-400 inline-block" />
                    <span>Uncertain</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <span className="w-2 h-2 rounded-full bg-rose-400 inline-block" />
                    <span>Different</span>
                  </span>
                  <span className="flex items-center space-x-1">
                    <span className="w-2 h-2 rounded-full bg-slate-500 inline-block" />
                    <span>Missing</span>
                  </span>
                </div>
              </div>

              {/* Extra Word Insertions */}
              {result.insertions && result.insertions.length > 0 && (
                <div className="p-2.5 rounded bg-amber-500/10 border border-amber-500/20 text-xs space-y-1">
                  <span className="text-[11px] font-mono text-amber-400 font-bold block">
                    Extra Words Detected:
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {result.insertions.map((ins, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[11px] font-mono"
                      >
                        +{ins.text}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Surface Recognized Speech Transcript */}
              {result.recognized_text && (
                <div className="p-2.5 rounded bg-surface border border-border/60 text-xs space-y-1">
                  <span className="text-[10px] font-mono text-text-secondary uppercase tracking-wider block font-semibold">
                    Recognised speech
                  </span>
                  <p className="text-xs text-text-primary italic">
                    "{result.recognized_text}"
                  </p>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
