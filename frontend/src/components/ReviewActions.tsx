import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Bookmark } from 'lucide-react';
import { apiClient } from '../api/client';

export function SavePhrase({ segmentId, phrase }: { segmentId: number; phrase?: string }) {
  const client = useQueryClient();
  const save = useMutation({
    mutationFn: () => apiClient.savePhrase(segmentId, phrase),
    onSuccess: () => client.invalidateQueries({ queryKey: ['reviews'] }),
  });
  return <>
    <button type="button" className="quiet-button" disabled={save.isPending}
      title={phrase ? 'Save the selected words in context' : 'Save this sentence for review'}
      onClick={() => save.mutate()}>
      <Bookmark size={15} />{phrase ? 'Save selected phrase' : 'Save phrase'}
    </button>
    {save.isSuccess && <span role="status">Saved for review</span>}
    {save.error && <span role="alert" className="text-danger">{save.error.message}</span>}
  </>;
}

export function DismissMistake({ attemptId }: { attemptId: number }) {
  const client = useQueryClient();
  const dismiss = useMutation({
    mutationFn: () => apiClient.dismissMistake(attemptId),
    onSuccess: () => client.invalidateQueries({ queryKey: ['reviews'] }),
  });
  return <>
    {dismiss.isSuccess
      ? <p role="status">Excluded from review. Your original attempt is still in your history.</p>
      : <button type="button" className="secondary-button text-xs" disabled={dismiss.isPending}
          onClick={() => dismiss.mutate()}>Not a mistake</button>}
    {dismiss.error && <span role="alert" className="text-danger">{dismiss.error.message}</span>}
  </>;
}
