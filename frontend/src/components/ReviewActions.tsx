import { useState } from 'react';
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

export function ExpressionPicker({segmentId, text}: {segmentId:number; text:string}) {
  // Use original offsets so punctuation, smart quotes and spacing survive verbatim.
  const words = Array.from(text.matchAll(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu));
  const [first,setFirst]=useState(0);
  const [last,setLast]=useState(0);
  if (!words.length) return null;
  const phrase=text.slice(words[first].index,words[last].index!+words[last][0].length);
  return <details className="space-y-2">
    <summary className="cursor-pointer text-sm text-blue-300">Save an expression</summary>
    <div className="flex flex-wrap gap-2">
      <label className="min-w-0">From word
        <select className="block border p-2 max-w-full rounded-control" value={first}
          onChange={e=>{const n=Number(e.target.value);setFirst(n);setLast(Math.max(n,last));}}>
          {words.map((w,i)=><option key={i} value={i}>{i+1} · {w[0]}</option>)}
        </select>
      </label>
      <label className="min-w-0">Through word
        <select className="block border p-2 max-w-full rounded-control" value={last} onChange={e=>setLast(Number(e.target.value))}>
          {words.map((w,i)=>i>=first && <option key={i} value={i}>{i+1} · {w[0]}</option>)}
        </select>
      </label>
    </div>
    <p>Selected · {phrase}</p>
    <SavePhrase key={phrase} segmentId={segmentId} phrase={phrase}/>
  </details>;
}
