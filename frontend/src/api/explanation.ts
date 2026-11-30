import { apiClient } from './client';
import type { TutorExplanationDTO } from './types';
const pendingExplanations = new Map<string, Promise<TutorExplanationDTO>>();
export const PROFILE = 'sentence-british-v2';
export function requestExplanation(id: number, reference: string) {
  const key = id + ':' + reference;
  let pending = pendingExplanations.get(key);
  if (!pending) {
    pending = apiClient.explainSegment(id, 'en');
    pendingExplanations.set(key, pending);
    const clear = () => { if (pendingExplanations.get(key) === pending) pendingExplanations.delete(key); };
    pending.then(clear, clear);
  }
  return pending;
}
