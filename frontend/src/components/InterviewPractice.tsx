import { useContext, useEffect, useRef, useState } from 'react';
import { ArrowUpRight, BookOpen, Mic, Square } from 'lucide-react';
import { useRecorder } from '../hooks/useRecorder';
import { OpenGrammar } from '../grammar/GrammarButton';
import { readLocal, writeLocal } from '../utils/localPreferences';
import { PracticeDialog } from './PracticeDialog';
import { advancedTasks, goals, type Goal, type Task } from './advancedTasks';

type Stage = 'first' | 'transfer';
type Drafts = Record<Stage, string>;
type Recall = { due: number; expression: string };
const draftKey = (task: Task) => 'responses.' + task.lesson;
const recallKey = (task: Task) => 'recall.' + task.lesson;

function loadDrafts(task: Task): Drafts | null {
  const saved = readLocal(draftKey(task)) as Partial<Drafts> | null;
  return typeof saved?.first === 'string' && typeof saved.transfer === 'string'
    ? { first: saved.first, transfer: saved.transfer }
    : null;
}

function getDue(task: Task): Recall | undefined {
  const value = readLocal(recallKey(task)) as Partial<Recall> | null;
  if (typeof value?.due === 'number' && value.due <= Date.now() && typeof value.expression === 'string')
    return { due: value.due, expression: value.expression };
}

function Response({
  task,
  drafts,
  onChange,
  recall,
  onComplete,
}: {
  task: Task;
  drafts: Drafts;
  onChange: (next: Drafts) => void;
  recall?: Recall;
  onComplete: () => void;
}) {
  const [stage, setStage] = useState<Stage>('first');
  const [reflection, setReflection] = useState(false);
  const [hint, setHint] = useState(0);
  const [saved, setSaved] = useState(() => Boolean(loadDrafts(task)));
  const [notice, setNotice] = useState('');
  const [expression, setExpression] = useState('');
  const [scheduled, setScheduled] = useState(false);
  const [recordedStage, setRecordedStage] = useState<Stage>();
  const recorder = useRecorder({
    onBeforeStart: () => {
      setRecordedStage(stage);
      setReflection(false);
    },
  });
  const audio = recordedStage === stage ? recorder.audioUrl : null;
  const response = useRef<HTMLTextAreaElement>(null);
  const openGrammar = useContext(OpenGrammar);
  const busy = ['requesting_permission', 'stopping'].includes(recorder.state);
  const locked = busy || recorder.isRecording;
  const text = drafts[stage];
  const prompt = recall ? task.later : stage === 'first' ? task.prompt : task.transfer;

  function switchStage(next: Stage) {
    setStage(next);
    setHint(0);
    setReflection(false);
    requestAnimationFrame(() => response.current?.focus());
  }

  function save(value: Drafts | null) {
    if (!writeLocal(draftKey(task), value))
      return setNotice('Storage unavailable. Your saved drafts could not be changed.');
    setSaved(Boolean(value));
    if (!value) {
      onChange({ first: '', transfer: '' });
      setReflection(false);
    }
    setNotice(value ? 'Both drafts saved in this browser.' : 'Both drafts deleted.');
  }

  function schedule() {
    const due = new Date();
    due.setDate(due.getDate() + 2);
    if (!writeLocal(recallKey(task), { due: due.getTime(), expression: expression.trim() }))
      return setNotice('Storage unavailable. The review could not be scheduled.');
    setScheduled(true);
  }

  return (
    <>
      <p className="eyebrow">{recall ? 'Recall · ' + task.focus : stage === 'first' ? task.focus : 'New situation'}</p>
      <label className="block font-medium">
        {prompt}
        <textarea
          className="block w-full mt-3 p-3 rounded-control border font-normal"
          ref={response}
          rows={3}
          maxLength={2000}
          placeholder="Answer in your own words"
          value={text}
          onChange={(event) => {
            onChange({ ...drafts, [stage]: event.target.value });
            setReflection(false);
            setNotice('');
          }}
        />
      </label>
      <div className="flex flex-wrap gap-2">
        <button
          className="primary-button"
          disabled={locked || (!text.trim() && !audio)}
          onClick={() => setReflection(true)}
        >
          Check my response
        </button>
        <button
          className="secondary-button"
          disabled={busy}
          onClick={recorder.isRecording ? recorder.stopRecording : recorder.startRecording}
        >
          {recorder.isRecording ? (
            <>
              <Square size={15} />
              Stop recording
            </>
          ) : (
            <>
              <Mic size={15} />
              {recorder.audioUrl ? 'Record again' : 'Record my response'}
            </>
          )}
        </button>
      </div>
      {audio && <audio aria-label="My practice response" className="w-full" controls src={audio} />}
      {recordedStage === stage && recorder.errorMessage && (
        <p role="alert" className="text-amber-300">
          {recorder.errorMessage} You can still practise in writing.
        </p>
      )}
      {reflection && (
        <div className="space-y-3 border-l-2 border-emerald-400 pl-3">
          <p role="status">Read your answer aloud or listen to your recording. {task.check}</p>
          {recall?.expression && <p>Expression to recall · {recall.expression}</p>}
          {!recall && stage === 'first' && (
            <details>
              <summary className="cursor-pointer text-blue-300">Compare clarity, tone and purpose</summary>
              {hint < 3 && <blockquote className="mt-2">{task.example}</blockquote>}
              <ul className="mt-3 space-y-1">
                <li><strong>Clarity</strong> · Which detail makes your meaning precise?</li>
                <li><strong>Tone</strong> · Which words would you change for this listener?</li>
                <li><strong>Purpose</strong> · {task.intent}</li>
              </ul>
            </details>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              className="secondary-button"
              disabled={locked}
              onClick={() => {
                setReflection(false);
                response.current?.focus();
                response.current?.select();
              }}
            >
              Try again
            </button>
            {recall ? (
              <button
                className="primary-button"
                disabled={locked}
                onClick={() => {
                  if (writeLocal(recallKey(task), null)) onComplete();
                  else setNotice('Storage unavailable. This review is still due.');
                }}
              >
                Finish review
              </button>
            ) : (
              stage === 'first' && (
                <button className="primary-button" disabled={locked} onClick={() => switchStage('transfer')}>
                  Try a new situation
                </button>
              )
            )}
          </div>
          {!recall &&
            (scheduled ? (
              <p>Review scheduled in two days.</p>
            ) : (
              <details>
                <summary className="cursor-pointer text-blue-300">Review in two days</summary>
                <label className="block my-2">
                  Expression to recall (optional)
                  <input
                    className="block mt-1 p-2 rounded-control border w-full"
                    value={expression}
                    maxLength={120}
                    onChange={(event) => setExpression(event.target.value)}
                  />
                </label>
                <button className="secondary-button" onClick={schedule}>
                  Schedule in this browser
                </button>
              </details>
            ))}
        </div>
      )}
      {!recall && stage === 'first' && (
        <div className="space-y-2">
          {hint > 0 && <p>{task.intent}</p>}
          {hint > 1 && <p>{task.form}</p>}
          {hint > 2 && <blockquote className="border-l-2 border-accent pl-4">{task.example}</blockquote>}
          <div className="flex flex-wrap gap-2">
            <button className="quiet-button" onClick={() => setHint((hint + 1) % 4)}>
              {['Show intent', 'Show structure', 'Show an example', 'Hide hints'][hint]}
            </button>
            {openGrammar && (
              <button
                className="quiet-button text-blue-300"
                disabled={locked}
                onClick={(event) => openGrammar(event.currentTarget, task.lesson)}
              >
                <BookOpen size={16} /> Review grammar · {task.focus}
              </button>
            )}
          </div>
        </div>
      )}
      {stage === 'transfer' && (
        <button className="quiet-button" disabled={locked} onClick={() => switchStage('first')}>
          Back to first situation
        </button>
      )}
      {!recall && (
        <div className="flex flex-wrap gap-2">
          <button
            className="quiet-button"
            disabled={!drafts.first.trim() && !drafts.transfer.trim()}
            onClick={() => save(drafts)}
          >
            Save drafts
          </button>
          {saved && (
            <button className="quiet-button" onClick={() => save(null)}>
              Delete saved drafts
            </button>
          )}
        </div>
      )}
      <p aria-live="polite">{notice}</p>
      <p className="text-xs leading-relaxed text-text-secondary">
        Self-assessment ·{' '}
        {recall ? 'Temporary response.' : 'Only saved drafts and scheduled reviews persist in this browser.'}{' '}
        One recording per exercise, up to 30 seconds. Closing clears the audio.
      </p>
    </>
  );
}

export function InterviewPractice({
  task = advancedTasks[0],
  recall,
  onComplete,
}: {
  task?: Task;
  recall?: Recall;
  onComplete?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [drafts, setDrafts] = useState<Drafts>(
    () => (!recall && loadDrafts(task)) || { first: '', transfer: '' },
  );
  return (
    <>
      <button
        type="button"
        className="practice-task"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        aria-label={(recall ? 'Review ' : '') + task.level + ' ' + task.title.toLowerCase()}
      >
        <span className="task-meta">
          <span>{task.level}</span>
          <ArrowUpRight size={16} />
        </span>
        <strong>{task.title}</strong>
        <span className="text-text-secondary text-xs">{recall ? task.goal : task.focus}</span>
      </button>
      {open && (
        <PracticeDialog title={task.level + ' · ' + task.title} onClose={() => setOpen(false)}>
          <Response
            task={task}
            drafts={drafts}
            onChange={setDrafts}
            recall={recall}
            onComplete={() => {
              setOpen(false);
              onComplete?.();
            }}
          />
        </PracticeDialog>
      )}
    </>
  );
}

export function AdvancedPractice() {
  const [goal, setGoal] = useState<Goal>(() => {
    const stored = readLocal('goal');
    return goals.find((g) => g === stored) ?? 'Work';
  });
  function dueTasks() {
    return advancedTasks.flatMap((task) => {
      const recall = getDue(task);
      return recall ? [{ task, recall }] : [];
    });
  }
  const [due, setDue] = useState(dueTasks);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const refresh = () => setDue(dueTasks());
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, []);
  return (
    <section aria-labelledby="practice-heading">
      <div className="section-heading">
        <h2 id="practice-heading" ref={heading} tabIndex={-1}>
          English practice
        </h2>
        <div role="group" aria-label="Practice goal" className="flex flex-wrap gap-1">
          {goals.map((item) => (
            <button
              key={item}
              className="quiet-button"
              aria-pressed={goal === item}
              onClick={() => {
                setGoal(item);
                writeLocal('goal', item);
              }}
            >
              {item}
            </button>
          ))}
        </div>
      </div>
      <div className="practice-grid">
        {advancedTasks
          .filter((t) => t.goal === goal)
          .map((task) => (
            <InterviewPractice key={task.lesson} task={task} />
          ))}
      </div>
      {due.length > 0 && (
        <>
          <h3 className="mt-4 mb-2 font-semibold">Due for recall</h3>
          <div className="practice-grid">
            {due.map(({ task, recall }) => (
              <InterviewPractice
                key={task.lesson}
                task={task}
                recall={recall}
                onComplete={() => {
                  setDue(dueTasks());
                  heading.current?.focus();
                }}
              />
            ))}
          </div>
        </>
      )}
    </section>
  );
}
