import { useQuery } from '@tanstack/react-query';
import { Download } from 'lucide-react';
import { apiClient } from '../api/client';
import type { VideoSummaryDTO, ReviewQueueDTO } from '../api/types';
import { ReviewStats } from './TodayReview';

type Totals = ReturnType<typeof libraryTotals>;

function libraryTotals(videos: VideoSummaryDTO[]) {
  return {
    videos: videos.length,
    finished: videos.filter((v) => v.segment_count > 0 && v.completed_count >= v.segment_count).length,
    sentences: videos.reduce((sum, v) => sum + v.segment_count, 0),
    completed: videos.reduce((sum, v) => sum + v.completed_count, 0),
  };
}

// Build a new plain-text document from aggregate counts alone. Never serialize
// library objects, which can include filenames, paths or private answers.
export function progressText(totals: Totals, stats: ReviewQueueDTO['stats']) {
  const matches = (key: keyof typeof stats) => stats[key].correct + ' / ' + stats[key].attempts;
  return [
    'FluentTube | Personal practice summary',
    'Current library | Cumulative counts | Self-reported practice, no exam score',
    '',
    'Videos completed: ' + totals.finished + ' / ' + totals.videos,
    'Sentences completed: ' + totals.completed + ' / ' + totals.sentences,
    '',
    'Dictation reviews | Exact matches / attempts',
    'Repeated: ' + matches('repeated'),
    'With help: ' + matches('assisted'),
    'First try in a new context: ' + matches('first_unseen'),
    '',
    'Excludes free responses. Zero attempts means no evidence yet.',
  ].join('\n');
}

export function LearningProgress({ videos }: { videos: VideoSummaryDTO[] }) {
  const totals = libraryTotals(videos);
  const reviews = useQuery({
    queryKey: ['reviews'],
    queryFn: () => apiClient.getReviews(),
    staleTime: 0,
    retry: false,
  });
  const stats = reviews.data?.stats;
  return (
    <div className="progress-view">
      <div>
        <p className="eyebrow">PERSONAL PRACTICE</p>
        <h1 className="text-3xl font-semibold mt-2">Your progress</h1>
        <p className="text-sm text-text-secondary mt-2">
          Cumulative activity in your current library. Free responses are separate.
        </p>
      </div>
      <dl className="progress-totals">
        <div>
          <dt>Videos completed</dt>
          <dd>
            {totals.finished} / {totals.videos}
          </dd>
        </div>
        <div>
          <dt>Sentences completed</dt>
          <dd>
            {totals.completed} / {totals.sentences}
          </dd>
        </div>
      </dl>
      <section className="progress-panel space-y-4">
        <h2>Dictation reviews</h2>
        {reviews.isLoading && <p role="status">Loading results…</p>}
        {reviews.isError ? (
          <div role="alert">
            Review totals unavailable.
            <button className="secondary-button mt-3" onClick={() => void reviews.refetch()}>
              Retry reviews
            </button>
          </div>
        ) : (
          stats && (
            <>
              <ReviewStats stats={stats} />
              <p className="text-sm text-text-secondary">
                {!stats.first_unseen.attempts
                  ? 'Try a phrase in another sentence. In Today’s review, choose another context and try it without a hint.'
                  : 'Compare a first attempt with later attempts. Try the same expression in your own words.'}
              </p>
              <p className="text-sm">
                Zero attempts means there is no evidence yet. These results are for practice only.
              </p>
            </>
          )
        )}
      </section>
      {stats && !reviews.isError && (
        <section className="progress-panel space-y-3">
          <h2>Practice summary</h2>
          <p className="text-sm text-text-secondary">
            The summary contains these counts only. Video titles, answers, names and
            recordings are excluded. Nothing is sent automatically.
          </p>
          <a
            className="primary-button"
            download="fluenttube-practice.txt"
            href={'data:text/plain;charset=utf-8,' + encodeURIComponent(progressText(totals, stats))}
          >
            <Download size={16} /> Download summary
          </a>
        </section>
      )}
    </div>
  );
}
