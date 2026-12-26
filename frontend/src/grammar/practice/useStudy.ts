import { useState } from 'react';
import { readLocal, writeLocal } from '../../utils/localPreferences';
import { prompts, nextReview, type Outcome, type Schedule } from './model';

const key = 'grammar.study.v1';
interface Data {
  saved: string[];
  examples: Record<string, string>;
  schedule: Schedule;
}

export function readStudy(): Data {
  const data = readLocal(key) as Partial<Data> | null;
  const study: Data = { saved: [], examples: {}, schedule: {} };
  for (const { id, topic } of prompts) {
    if (Array.isArray(data?.saved) && data.saved.includes(topic) && !study.saved.includes(topic))
      study.saved.push(topic);
    const text = data?.examples?.[topic];
    if (typeof text === 'string' && text.trim()) study.examples[topic] = text.slice(0, 500);
    const record = data?.schedule?.[id];
    if (
      record &&
      Number.isFinite(record.due) &&
      record.due >= 0 &&
      Number.isInteger(record.step) &&
      record.step >= 0 &&
      record.step <= 5
    ) {
      study.schedule[id] = { due: record.due, step: record.step };
    }
  }
  return study;
}

export function useStudy() {
  const [data, setData] = useState(readStudy);
  const [temporary, setTemporary] = useState(false);
  function update(change: Partial<Data>) {
    const next = { ...data, ...change };
    setData(next);
    setTemporary(!writeLocal(key, next));
  }
  return {
    ...data,
    temporary,
    toggle(topic: string) {
      update({
        saved: data.saved.includes(topic) ? data.saved.filter((t) => t !== topic) : [topic, ...data.saved],
      });
    },
    example(topic: string, text: string) {
      const examples = { ...data.examples };
      if (text.trim()) examples[topic] = text.trim().slice(0, 500);
      else delete examples[topic];
      update({ examples });
    },
    record(id: string, outcome: Outcome) {
      const review = nextReview(data.schedule[id], outcome, Date.now());
      update({ schedule: { ...data.schedule, [id]: review } });
      return review;
    },
  };
}
export type Study = ReturnType<typeof useStudy>;
