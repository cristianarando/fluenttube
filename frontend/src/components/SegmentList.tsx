import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CheckCircle2, Eye, Lock, ArrowRight } from 'lucide-react';
import { SegmentDTO } from '../api/types';
import { useStudyStore } from '../stores/useStudyStore';
import { ChoiceGroup } from './ChoiceGroup';

type SegmentFilter = 'all' | 'todo' | 'done';

function formatCompactTime(seconds: number): string {
  const whole = Math.max(0, Math.floor(seconds));
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export interface SegmentListProps {
  segments: SegmentDTO[];
  activeSegmentId: number | null;
  onSelectSegment: (segmentId: number) => void;
  className?: string;
}

export const SegmentList: React.FC<SegmentListProps> = ({
  segments,
  activeSegmentId,
  onSelectSegment,
  className = '',
}) => {
  const activeItemRef = useRef<HTMLButtonElement | null>(null);
  const { retryingSegmentId } = useStudyStore();
  const [filter, setFilter] = useState<SegmentFilter>('all');

  const listRef = useRef<HTMLUListElement>(null);
  // Scroll only the sentence list, never the video column or the page.
  useEffect(() => {
    const list = listRef.current;
    const item = activeItemRef.current;
    if (!list || !item) return;
    const viewport = list.getBoundingClientRect();
    const bounds = item.getBoundingClientRect();
    if (bounds.top < viewport.top) list.scrollTop += bounds.top - viewport.top;
    else if (bounds.bottom > viewport.bottom) list.scrollTop += bounds.bottom - viewport.bottom;
  }, [activeSegmentId, filter]);

  const indexedSegments = useMemo(
    () => segments.map((segment, index) => ({ segment, displayNumber: index + 1 })),
    [segments]
  );

  const visibleSegments = useMemo(() => {
    if (filter === 'all') return indexedSegments;
    return indexedSegments.filter(({ segment }) =>
      filter === 'done' ? segment.completed : !segment.completed
    );
  }, [indexedSegments, filter]);

  const nextUnfinished = useMemo(
    () =>
      segments.find((segment) => !segment.completed && segment.id !== activeSegmentId) ??
      segments.find((segment) => !segment.completed),
    [segments, activeSegmentId]
  );

  const showFilterBar = segments.length > 8;

  return (
    <div className={`flex flex-col min-h-0 h-full gap-2 ${className}`}>
      {showFilterBar && (
        <div className="flex items-center justify-between gap-2 flex-wrap shrink-0">
          <ChoiceGroup<SegmentFilter>
            size="sm"
            label="Filter sentences"
            value={filter}
            options={[
              { value: 'all', label: 'All' },
              { value: 'todo', label: 'Todo' },
              { value: 'done', label: 'Done' },
            ]}
            onChange={setFilter}
          />
          {nextUnfinished && (
            <button
              type="button"
              onClick={() => onSelectSegment(nextUnfinished.id)}
              className="quiet-button px-2 py-1 text-[11px] min-h-0 gap-1 text-accent hover:text-white"
              title="Jump to next unfinished sentence"
            >
              <span>Next todo</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {visibleSegments.length === 0 ? (
        <p role="status" className="text-xs text-text-secondary py-4 text-center">
          {filter === 'done' ? 'No completed sentences yet.' : 'Every sentence is completed!'}
        </p>
      ) : (
        <ul
          ref={listRef}
          role="list"
          aria-label="Sentence segment list"
          className="list-none p-0 m-0 space-y-1.5 overflow-y-auto max-h-[240px] lg:max-h-none pr-1.5 custom-scrollbar flex-1 min-h-0"
        >
          {visibleSegments.map(({ segment, displayNumber }) => {
            const isActive = segment.id === activeSegmentId;
            const isRetrying = retryingSegmentId === segment.id;
            const isRevealedOrDone = Boolean((segment.completed || segment.revealed) && !isRetrying);

            let statusIcon = (
              <span
                className="flex items-center text-slate-500"
                title="Incomplete — dictation required"
                aria-label="Incomplete"
              >
                <Lock className="w-3.5 h-3.5" />
              </span>
            );

            if (segment.completed) {
              statusIcon = (
                <span
                  className="flex items-center text-emerald-400"
                  title="Sentence completed"
                  aria-label="Completed"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                </span>
              );
            } else if (segment.revealed) {
              statusIcon = (
                <span
                  className="flex items-center text-amber-400"
                  title="Sentence revealed"
                  aria-label="Revealed"
                >
                  <Eye className="w-3.5 h-3.5" />
                </span>
              );
            }

            return (
              <li key={segment.id}>
                <button
                  ref={isActive ? activeItemRef : null}
                  type="button"
                  onClick={() => onSelectSegment(segment.id)}
                  aria-current={isActive ? 'true' : undefined}
                  title={`${segment.start_seconds.toFixed(1)}s – ${segment.end_seconds.toFixed(1)}s`}
                  aria-label={`Sentence ${displayNumber}, ${segment.start_seconds.toFixed(1)} to ${segment.end_seconds.toFixed(1)} seconds, ${
                    segment.completed ? 'completed' : segment.revealed ? 'revealed' : 'hidden'
                  }`}
                  className={`w-full text-left p-2.5 rounded-control transition-all duration-150 flex items-center justify-between border ${
                    isActive
                      ? 'bg-surface-raised border-accent text-white shadow-md shadow-accent/5 ring-1 ring-accent/30'
                      : 'bg-surface/70 border-border/60 text-text-secondary hover:bg-surface-raised/60 hover:border-border hover:text-text-primary'
                  }`}
                >
                  <div className="flex items-center space-x-2 min-w-0 pr-2">
                    {/* Display Number independent of DB ID */}
                    <span
                      className={`font-mono text-xs font-semibold px-1.5 py-0.5 rounded shrink-0 ${
                        isActive
                          ? 'bg-accent/20 text-accent'
                          : 'bg-background/80 text-text-secondary'
                      }`}
                    >
                      #{displayNumber}
                    </span>

                    {/* Compact Timestamp */}
                    <span className="font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                      {formatCompactTime(segment.start_seconds)}
                    </span>

                    {/* Concealed Answer vs Visible Completed Text */}
                    <div className="truncate text-xs">
                      {isRevealedOrDone ? (
                        <span className="text-text-primary font-normal">{segment.text}</span>
                      ) : (
                        <span
                          className="text-slate-500 font-mono tracking-widest text-[11px] select-none"
                          aria-label="Sentence hidden until completed"
                        >
                          ••••••••••••••••••
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Status indicator */}
                  <div className="shrink-0 pl-1 flex items-center space-x-1.5">
                    {statusIcon}
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
