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

export function compareConfidence(key: string, choice: Confidence, exact: boolean) {
  const previous = readLocal(key) as { total: number; missed: number } | null;
  const valid =
    previous &&
    Number.isSafeInteger(previous.total) &&
    Number.isSafeInteger(previous.missed) &&
    previous.total >= previous.missed &&
    previous.missed >= 0;
  const total = (valid ? previous.total : 0) + 1;
  const missed = (valid ? previous.missed : 0) + (exact ? 0 : 1);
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
