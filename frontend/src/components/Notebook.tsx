import { useContext, useState } from 'react';
import { OpenGrammar } from '../grammar/GrammarButton';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ExpressionDTO, MistakeDTO, ReviewContextDTO } from '../api/types';
import { confidenceCounts } from '../utils/reviewPreferences';
import { apiClient } from '../api/client';
import { PracticeDialog } from './PracticeDialog';
import { DismissMistake } from './ReviewActions';

const labels = { omission: 'Missing', insertion: 'Extra', substitution: 'Changed' };
const contrasts: Record<string, [string, string]> = {
  have: [
    'After a modal, have + past participle places an alternative in the past. In speech, have often reduces to /əv/.',
    'They might ___ taken a different route.',
  ],
  the: [
    'Use the for an identifiable referent. Listen for its weak form /ðə/ before consonants.',
    'We hired a van. I drove ___ van home.',
  ],
  to: [
    'The infinitive after agree takes to, often unstressed before a consonant.',
    'We agreed ___ postpone the vote.',
  ],
  a: [
    'An indefinite singular count noun often needs a determiner on first mention.',
    'She offered me ___ lift.',
  ],
  been: [
    'In a perfect passive, been connects have to the past participle.',
    'The dates have already ___ confirmed.',
  ],
  of: ['The preposition of can reduce to a vowel before a consonant.', 'They made the most ___ their time.'],
  had: [
    'In a past perfect construction, had marks an event as earlier than another past event.',
    'By the time we got back, the others ___ already left.',
  ],
  would: [
    'A past counterfactual often uses would have in the result clause.',
    'If I had known, I ___ have called.',
  ],
};

function Challenge({ mistake }: { mistake: MistakeDTO }) {
  const [answer, setAnswer] = useState('');
  const [checked, setChecked] = useState(false);
  const word = mistake.word.toLowerCase();
  const openGrammar = useContext(OpenGrammar);
  const topic =
    word === 'have'
      ? 'past-modals'
      : word === 'would' || word === 'had'
        ? 'mixed-conditionals'
        : word === 'been'
          ? 'reporting-time'
          : word === 'though' || word === 'if'
            ? 'remote-concession'
            : undefined;
  const example =
    mistake.operation === 'omission' && Object.prototype.hasOwnProperty.call(contrasts, word)
      ? contrasts[word]
      : null;
  return (
    <div className="space-y-2 rounded-control bg-background p-3">
      {example ? (
        <>
          <p>{example[0]}</p>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              setChecked(true);
            }}
          >
            <label className="block">
              {example[1]}
              <input
                className="block mt-1 rounded-control p-2 border w-full"
                value={answer}
                maxLength={80}
                autoComplete="off"
                onChange={(e) => {
                  setAnswer(e.target.value);
                  setChecked(false);
                }}
              />
            </label>
            <button className="secondary-button" disabled={!answer.trim()}>
              Check missing word
            </button>
            <p role="status">
              {checked &&
                (answer.trim().toLowerCase() === word ? 'Correct.' : 'Try the word from this pattern again.')}
            </p>
          </form>
        </>
      ) : (
        <p>
          {mistake.operation === 'insertion'
            ? 'You added this word in more than one sentence. Read both aloud without it and compare the rhythm.'
            : 'This word differs in multiple sentences. Use it in a new sentence, then compare its position with the examples below.'}
        </p>
      )}
      {openGrammar && topic && (
        <button
          className="quiet-button text-blue-300"
          onClick={(event) => openGrammar(event.currentTarget, topic)}
        >
          Practise a related contrast
        </button>
      )}
    </div>
  );
}

function Mistake({ item }: { item: MistakeDTO }) {
  const client = useQueryClient();
  const change = useMutation({
    mutationFn: () => apiClient.changeReview('resolve', item),
    onSuccess: () => client.invalidateQueries({ queryKey: ['reviews'] }),
  });
  return (
    <div className="space-y-2 border-t border-border pt-3">
      <p className="text-xs text-text-secondary">
        {item.title} · Sentence {item.position + 1}
      </p>
      <p className="text-amber-200">You wrote · {item.answer}</p>
      <p>Transcript · {item.sentence}</p>
      <div className="flex flex-wrap gap-2">
        <button className="secondary-button" disabled={change.isPending} onClick={() => change.mutate()}>
          Resolve sentence
        </button>
        <DismissMistake attemptId={item.attempt_id} />
      </div>
      {change.error && <p role="alert">{change.error.message}</p>}
    </div>
  );
}

function clipCount(group: MistakeDTO[]) {
  const count = new Set(group.map((item) => item.video_id)).size;
  return count === 1 ? '1 clip' : count + ' clips';
}

function Mistakes({ items }: { items: MistakeDTO[] }) {
  const groups = new Map<string, MistakeDTO[]>();
  for (const item of items) {
    const label = labels[item.operation] + ' · ' + item.word;
    const group = groups.get(label) ?? [];
    group.push(item);
    groups.set(label, group);
  }
  if (!items.length) return <p>No unresolved dictation errors.</p>;
  return (
    <>
      <p className="text-text-secondary">
        Latest checked answers. Resolving a sentence keeps its history and removes all its current errors.
      </p>
      {Array.from(groups)
        .sort((a, b) => b[1].length - a[1].length)
        .map(([label, group]) => (
          <details className="space-y-3" key={label}>
            <summary className="cursor-pointer font-semibold text-blue-300">
              {label} · {group.length} {group.length === 1 ? 'sentence' : 'sentences'} · {clipCount(group)}
            </summary>
            {group.length > 1 && <Challenge mistake={group[0]} />}
            {group.map((item) => (
              <Mistake item={item} key={item.segment_id} />
            ))}
          </details>
        ))}
    </>
  );
}

type StartReview = (target: ReviewContextDTO, card: ExpressionDTO) => void;

function Card({ card, start }: { card: ExpressionDTO; start: StartReview }) {
  const client = useQueryClient();
  const [example, setExample] = useState(card.example);
  const [confirm, setConfirm] = useState(false);
  const [search, setSearch] = useState(false);
  const sure = confidenceCounts(card.id, 'Sure', false);
  const unsure = confidenceCounts(card.id, 'Unsure', false);
  const matches = useQuery({
    queryKey: ['matches', card.id],
    queryFn: () => apiClient.getMatches(card.id),
    enabled: search,
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  const update = useMutation({
    mutationFn: (remove: boolean) =>
      remove ? apiClient.deleteExpression(card.id) : apiClient.updateExample(card.id, example),
    onSuccess: () => client.invalidateQueries({ queryKey: ['reviews', 'notebook'] }),
  });
  const pair = useMutation({
    mutationFn: (context: ReviewContextDTO) => apiClient.pairExpression(card.id, context.segment_id),
    onSuccess: (_, context) => {
      void client.invalidateQueries({ queryKey: ['reviews'] });
      start(context, card);
    },
  });
  return (
    <article className="space-y-3 border-t border-border pt-3">
      <h3 className="font-semibold text-base">{card.phrase}</h3>
      <p className="text-xs text-text-secondary">
        {card.title} · Sentence {card.position + 1}
      </p>
      {(sure.total > 0 || unsure.total > 0) && (
        <div className="text-sm space-y-1">
          <p>Unaided matches in this browser</p>
          {sure.total > 0 && <p className={sure.missed ? 'text-amber-200' : 'text-emerald-300'}>
            Sure · {sure.total - sure.missed} of {sure.total} correct
          </p>}
          {unsure.total > 0 && <p>Unsure · {unsure.total - unsure.missed} of {unsure.total} correct</p>}
        </div>
      )}
      <details>
        <summary className="cursor-pointer text-blue-300">Original sentence</summary>
        <p>{card.sentence}</p>
      </details>
      <label className="block">
        My example
        <textarea
          value={example}
          maxLength={1000}
          rows={2}
          className="block rounded-control border p-2 mt-1 w-full"
          disabled={update.isPending}
          onChange={(event) => {
            setExample(event.target.value);
            update.reset();
          }}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          className="secondary-button"
          disabled={update.isPending || example.trim() === card.example}
          onClick={() => update.mutate(false)}
        >
          Save example
        </button>
        <button className="secondary-button" aria-expanded={search} onClick={() => setSearch(!search)}>
          Find other clips
        </button>
        <button className="quiet-button" onClick={() => setConfirm(!confirm)}>
          {confirm ? 'Cancel' : 'Remove card'}
        </button>
      </div>
      {confirm && (
        <button className="secondary-button" disabled={update.isPending} onClick={() => update.mutate(true)}>
          Delete card and example
        </button>
      )}
      {update.isSuccess && <p role="status">Example saved.</p>}
      {search && (
        <>
          {matches.isLoading && <p role="status">Searching clips…</p>}
          {matches.isError && (
            <button className="secondary-button" onClick={() => void matches.refetch()}>
              Retry search
            </button>
          )}
          {matches.data?.length === 0 && <p>No matching clips available.</p>}
          {matches.data?.map((context) => (
            <button
              className="secondary-button"
              key={context.segment_id}
              disabled={pair.isPending}
              onClick={() => pair.mutate(context)}
            >
              Practise · {context.title} · Sentence {context.position + 1}
            </button>
          ))}
        </>
      )}
      {(update.error || pair.error) && <p role="alert">{(update.error ?? pair.error)?.message}</p>}
    </article>
  );
}

export function Notebook({ close, start }: { close: () => void; start: StartReview }) {
  const [tab, setTab] = useState<'Errors' | 'Expressions'>('Errors');
  const notebook = useQuery({
    queryKey: ['reviews', 'notebook'],
    queryFn: () => apiClient.getNotebook(),
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
  return (
    <PracticeDialog title="Notebook" onClose={close}>
      <div className="flex gap-2" role="group" aria-label="Notebook section">
        {(['Errors', 'Expressions'] as const).map((t) => (
          <button key={t} className="secondary-button" aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      {notebook.isLoading && <p role="status">Opening notebook…</p>}
      {notebook.isError ? (
        <button className="secondary-button" onClick={() => void notebook.refetch()}>
          Retry notebook
        </button>
      ) : (
        notebook.data &&
        (tab === 'Errors' ? (
          <Mistakes items={notebook.data.mistakes} />
        ) : notebook.data.cards.length ? (
          notebook.data.cards.map((card) => <Card key={card.id} card={card} start={start} />)
        ) : (
          <p>No expressions saved. Select words in a dictation answer to save a card.</p>
        ))
      )}
    </PracticeDialog>
  );
}
