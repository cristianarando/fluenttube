import { readLocal, writeLocal } from './localPreferences';

export type Confidence = 'Sure' | 'Unsure';
export const limits = [0, 1, 3, 5, 10, 20, 50];

export function readLimit() {
  const limit = readLocal('review.limit');
  return typeof limit === 'number' && limits.includes(limit) ? limit : 0;
}

export function dailyCount() {
  const count = readLocal('review.daily') as { day: string; count: number } | null;
  return count?.day === new Date().toDateString() && Number.isSafeInteger(count.count) && count.count > 0
    ? count.count
    : 0;
}

export function recordReview() {
  writeLocal('review.daily', { day: new Date().toDateString(), count: dailyCount() + 1 });
}

export function confidenceCounts(identity: string, choice: Confidence, assisted: boolean) {
  const key = ['confidence', identity, choice, assisted ? 'assisted' : 'independent'].join('.');
  const previous = readLocal(key) as { total: number; missed: number } | null;
  const valid =
    previous &&
    Number.isSafeInteger(previous.total) &&
    Number.isSafeInteger(previous.missed) &&
    previous.total >= previous.missed &&
    previous.missed >= 0;
  return {key, total: valid ? previous.total : 0, missed: valid ? previous.missed : 0};
}

export function compareConfidence(identity: string, choice: Confidence, exact: boolean, assisted: boolean) {
  const counts = confidenceCounts(identity, choice, assisted);
  const {key} = counts;
  const total = counts.total + 1;
  const missed = counts.missed + (exact ? 0 : 1);
  writeLocal(key, { total, missed });
  return (
    choice +
    ' · ' +
    (exact ? 'Matched' : 'Missed') +
    ' · ' +
    missed +
    ' missed out of ' +
    total +
    ' marked “' +
    choice +
    '” for this prompt.'
  );
}
