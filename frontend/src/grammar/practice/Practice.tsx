import { useRef, useState, useEffect } from 'react';
import { ArrowRight, Check, Clock3, RotateCcw, Shuffle, X } from 'lucide-react';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { groups, guideById } from '../usage/model';
import {
  duePrompts,
  matches,
  mixed,
  prompts,
  shuffled,
  splitGap,
  type Outcome,
  type Prompt,
  type Track,
} from './model';
import type { Study } from './useStudy';

export interface Session {
  track: Track;
  cards?: Prompt[];
}
interface Props extends Session {
  study: Study;
  close: () => void;
  returnTo: React.RefObject<HTMLElement | null>;
  openTopic: (topic: string) => void;
}

export function Practice({ track, cards, study, close, returnTo, openTopic }: Props) {
  const dialog = useRef<HTMLElement>(null);
  const [queue, setQueue] = useState(cards);
  const [index, setIndex] = useState(0);
  const [retry, setRetry] = useState<Prompt[]>([]);
  const [recalls, setRecalls] = useState(0);
  const current = queue?.[index];
  useDialogFocus(dialog, true, close, undefined, returnTo);

  function begin(next: Prompt[]) {
    setIndex(0);
    setQueue(next);
    setRetry([]);
    setRecalls(0);
  }

  return (
    <section
      ref={dialog}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={track + ' practice'}
      className="grammar-workspace study-layer"
    >
      <div className="study-panel">
        <header>
          <span>{track} practice</span>
          <button type="button" aria-label="Close practice" onClick={close}>
            <X size={19} />
          </button>
        </header>
        {study.temporary && <p role="status">Storage unavailable. Changes last until you close Grammar.</p>}
        {!queue ? (
          <Picker track={track} study={study} begin={begin} />
        ) : current ? (
          <>
            <div className="study-meter">
              <progress aria-label="Questions completed" value={index} max={queue.length} />
              <span>
                {index + 1} / {queue.length}
              </span>
            </div>
            <Question
              key={current.id}
              prompt={current}
              study={study}
              final={index + 1 === queue.length}
              next={(outcome) => {
                if (outcome === 'missed') setRetry([...retry, current]);
                if (outcome === 'recall') setRecalls(recalls + 1);
                setIndex(index + 1);
              }}
            />
          </>
        ) : (
          <div className="study-results">
            <h2 tabIndex={-1} ref={(node) => node?.focus()}>
              Round complete
            </h2>
            <p>
              {recalls} recalled independently · {queue.length - retry.length - recalls} with help ·{' '}
              {retry.length} to revisit
            </p>
            <p>
              {retry.length
                ? 'Try the missed questions again now or revisit them in ten minutes.'
                : study.temporary
                  ? 'You can review these questions again while Grammar is open.'
                  : 'Your next reviews are scheduled in this browser.'}
            </p>
            <div className="study-actions">
              {retry.length > 0 && (
                <button type="button" className="study-primary" onClick={() => begin(shuffled(retry))}>
                  <RotateCcw size={16} />
                  Retry missed
                </button>
              )}
              <button type="button" onClick={() => setQueue(undefined)}>
                Another round
              </button>
              <button type="button" onClick={close}>
                Done
              </button>
            </div>
            <div className="study-revisit">
              <strong>Explore the examples</strong>
              {[...new Set(queue.map((p) => p.topic))].map((topic) => (
                <button key={topic} type="button" onClick={() => openTopic(topic)}>
                  {guideById.get(topic)?.title ?? queue.find((p) => p.topic === topic)?.category}
                  <ArrowRight size={14} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Picker({ track, study, begin }: { track: Track; study: Study; begin: (cards: Prompt[]) => void }) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const [level, setLevel] = useState('All');
  const [group, setGroup] = useState('All topics');
  const pool = prompts.filter((p) => p.track === track);
  const selected = pool.filter(
    (p) => (level === 'All' || p.level === level) && (group === 'All topics' || p.category === group),
  );
  const saved = selected.filter((p) => study.saved.includes(p.topic) || study.examples[p.topic]);
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const due = duePrompts(pool, study.schedule, now);
  const upcoming = pool
    .map((p) => study.schedule[p.id]?.due)
    .filter((d) => d > now)
    .sort((a, b) => a - b)[0];

  return (
    <div className="study-picker">
      <h2 tabIndex={-1} ref={title}>
        Mixed practice
      </h2>
      <div className="grammar-levels" role="group" aria-label="Practice level">
        {['All', 'B2', 'C1', 'C2'].map((l) => (
          <button type="button" key={l} aria-pressed={l === level} onClick={() => setLevel(l)}>
            {l}
          </button>
        ))}
      </div>
      {track === 'Vocabulary' && (
        <label>
          Focus
          <select aria-label="Focus" value={group} onChange={(e) => setGroup(e.target.value)}>
            {['All topics', ...groups].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
        </label>
      )}
      <div className="study-actions">
        <button
          className="study-primary"
          type="button"
          disabled={!selected.length}
          onClick={() => begin(mixed(selected, study.schedule, Date.now()))}
        >
          <Shuffle size={15} />
          Start round · {Math.min(selected.length, 6)}
        </button>
        {saved.length > 0 && (
          <button type="button" onClick={() => begin(mixed(saved, study.schedule, Date.now()))}>
            From saved · {Math.min(saved.length, 6)}
          </button>
        )}
      </div>
      <p role="status">
        {selected.length
          ? selected.length + ' questions available. Due and unseen questions come first.'
          : 'No questions match. Try another level.'}
      </p>
      <div className="study-revisit">
        <strong>
          <Clock3 size={16} />
          Spaced review · All {track.toLowerCase()} levels
        </strong>
        {due.length ? (
          <button type="button" onClick={() => begin(due.slice(0, 10))}>
            Review due · {Math.min(due.length, 10)} of {due.length}
            <ArrowRight size={15} />
          </button>
        ) : (
          <p>{upcoming ? 'Next review ' + reviewTime(upcoming) : 'Your first answer schedules a review.'}</p>
        )}
      </div>
    </div>
  );
}

function reviewTime(time: number) {
  return new Date(time).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface QuestionProps {
  prompt: Prompt;
  study: Study;
  final: boolean;
  next: (outcome: Outcome) => void;
}
function Question({ prompt, study, final, next }: QuestionProps) {
  const [input, setInput] = useState('');
  const [hint, setHint] = useState(false);
  const [options, setOptions] = useState<string[]>();
  const [feedback, setFeedback] = useState<{ outcome: Outcome; due: number; attempt: string }>();
  const { before, answer, after } = splitGap(prompt.sentence);
  const correct = feedback && feedback.outcome !== 'missed';
  const rejected = guideById
    .get(prompt.topic)
    ?.options.find((o) => o.phrase === feedback?.attempt.toLowerCase());
  const suggestion = answer
    .split(' ')
    .map((word) => word[0] + '·'.repeat(word.length - 1))
    .join('  ');

  function check(attempt: string) {
    if (feedback) return;
    const outcome: Outcome = matches(prompt, attempt) ? (hint || options ? 'supported' : 'recall') : 'missed';
    const review = study.record(prompt.id, outcome);
    setFeedback({ outcome, due: review.due, attempt });
  }
  return (
    <div className="study-question">
      <div className="grammar-meta">
        <span>{prompt.level}</span>
        {prompt.category}
      </div>
      <p id="task-instruction">{prompt.task}</p>
      <blockquote id="task-sentence">
        {before}
        {feedback ? (
          <mark>{answer}</mark>
        ) : (
          <span className="study-gap">
            <span className="sr-only">blank</span>
          </span>
        )}
        {after}
      </blockquote>
      {feedback ? (
        <div className="study-feedback">
          <div role="status">
            <strong>
              {correct ? (
                <>
                  <Check size={16} /> {feedback.outcome === 'recall' ? 'Recalled' : 'Correct with help'}
                </>
              ) : feedback.attempt ? (
                'Compare your wording'
              ) : (
                'Model answer'
              )}
            </strong>
            {!correct && feedback.attempt && (
              <p>
                {rejected ? (
                  <>
                    “{rejected.phrase}” fits a different context. {rejected.note}
                  </>
                ) : (
                  <>
                    Your answer was “{feedback.attempt}”.{' '}
                    {options?.includes(feedback.attempt)
                      ? ''
                      : 'This exercise checks a specific expression. Other wording may work.'}
                  </>
                )}
              </p>
            )}
            <p>{prompt.reason}</p>
            <small>Next review · {reviewTime(feedback.due)}</small>
          </div>
          <div className="study-actions">
            <button type="button" autoFocus className="study-primary" onClick={() => next(feedback.outcome)}>
              {final ? 'See results' : 'Next question'}
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (input.trim()) check(input.trim());
          }}
        >
          <label>
            Complete the gap
            <input
              aria-describedby="task-instruction task-sentence"
              type="text"
              maxLength={120}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              autoCapitalize="off"
              placeholder="Type the missing words"
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
          </label>
          {hint && (
            <p role="status" className="study-hint">
              {suggestion}
            </p>
          )}
          {options && (
            <div className="study-actions study-choices" role="group" aria-label="Possible answers">
              {options.map((o) => (
                <button type="button" key={o} onClick={() => check(o)}>
                  {o}
                </button>
              ))}
            </div>
          )}
          <div className="study-actions">
            <button className="study-primary" disabled={!input.trim()} type="submit">
              Check answer
            </button>
            {!hint && !options && (
              <button type="button" onClick={() => setHint(true)}>
                Hint
              </button>
            )}
            {!options && (
              <button type="button" onClick={() => setOptions(shuffled(prompt.choices))}>
                Show choices
              </button>
            )}
            <button type="button" onClick={() => check('')}>
              Reveal answer
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
