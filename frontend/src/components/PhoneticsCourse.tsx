import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { request, phoneticsAudioUrl } from '../api/client';
import { ChoiceGroup } from './ChoiceGroup';
import { AudioClip } from './AudioClip';

interface Unit { id: string; title: string; example: string; instruction: string; focus: string; completed: boolean; takes?: string[] }
interface Question { id: string; prompt: string; options: { id: string; label: string }[] }

const BLOCK_OPTIONS = [
  { value: 'A', label: 'A · Pairs' },
  { value: 'B', label: 'B · Stress' },
  { value: 'C', label: 'C · Rhythm' },
  { value: 'D', label: 'D · Connected' },
] as const;

const BLOCK_TITLES: Record<string, string> = {
  A: 'Sound pairs',
  B: 'Stress and focus',
  C: 'Rhythm and phrasing',
  D: 'Connected speech and variation',
};

function UnitPractice({ unit, onComplete }: { unit: Unit; onComplete: () => void }) {
  const [question, setQuestion] = useState<Question>();
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function begin() {
    setBusy(true); setError('');
    try {
      setQuestion(await request<Question>(`/phonetics/quizzes/${unit.id}`, { method: 'POST' }));
      setFeedback('');
    } catch { setError('Could not load the activity. Please try again.'); }
    finally { setBusy(false); }
  }
  async function choose(option: string) {
    if (!question || busy) return;
    setBusy(true); setError('');
    try {
      const result = await request<{ correct: boolean; solution: string; explanation: string }>(`/phonetics/quizzes/${question.id}/answer`, {
        method: 'POST', body: JSON.stringify({ selected_id: option }),
      });
      setFeedback((result.correct ? 'Correct. ' : 'Answer: ' + result.solution + '. ') + result.explanation);
      if (result.correct) onComplete();
    } catch { setError('Could not save your answer. Retry the same choice.'); }
    finally { setBusy(false); }
  }
  return (
    <article className="course-card space-y-4 rounded-panel border border-border bg-surface p-5">
      <div className="space-y-1">
        <span className="text-[11px] font-mono uppercase tracking-wider text-accent">
          {BLOCK_TITLES[unit.id[0]] ?? 'Guided unit'}
        </span>
        <h3 className="text-xl font-semibold text-text-primary">{unit.id} · {unit.title}</h3>
      </div>
      <p className="text-sm text-text-secondary leading-relaxed">{unit.instruction}</p>
      <blockquote lang="en" className="border-l-2 border-accent pl-3.5 text-lg text-text-primary">
        {unit.example}
      </blockquote>
      {unit.takes?.length ? (
        <div className="grid sm:grid-cols-2 gap-3">
          {unit.takes.map((label, i) => (
            <AudioClip key={i} label={label} src={phoneticsAudioUrl('/course/' + unit.id + '/takes/' + i)} />
          ))}
        </div>
      ) : (
        <AudioClip label="Unit example" src={phoneticsAudioUrl('/audio/' + unit.id)} />
      )}
      <div className="pt-1 space-y-3 border-t border-border/60">
        <button type="button" className="primary-button" disabled={busy} onClick={begin}>
          {question ? 'Repeat activity' : 'Check understanding'}
        </button>
        {question && (
          <div className="space-y-2.5">
            <p className="text-sm font-medium text-text-primary">{question.prompt}</p>
            <div className="flex flex-wrap gap-2">
              {question.options.map(opt => (
                <button
                  key={opt.id}
                  type="button"
                  className="secondary-button"
                  disabled={busy || !!feedback}
                  onClick={() => choose(opt.id)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {feedback && <p role="status" className="text-sm text-text-primary bg-background/60 border border-border rounded-control p-3">{feedback}</p>}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </article>
  );
}

export function PhoneticsCourse() {
  const [units, setUnits] = useState<Unit[]>([]);
  const [index, setIndex] = useState(0);
  const [block, setBlock] = useState('A');
  const [mobileIndexOpen, setMobileIndexOpen] = useState(false);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setError(false);
    request<Unit[]>('/phonetics/course')
      .then(rows => {
        if (!active) return;
        setUnits(rows);
        const startIdx = Math.max(0, rows.findIndex(row => !row.completed));
        setIndex(startIdx);
        if (rows[startIdx]) setBlock(rows[startIdx].id[0]);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => { active = false; };
  }, [retry]);

  const unit = units[index];
  if (error) return <button type="button" className="secondary-button mt-4" onClick={() => setRetry(n => n + 1)}>Retry loading course</button>;
  if (!unit) return <p role="status" className="mt-4 text-sm text-text-secondary">Loading units…</p>;

  const completedCount = units.filter(u => u.completed).length;
  const pct = units.length ? Math.round((completedCount / units.length) * 100) : 0;

  return (
    <div className="course-layout" data-browsing={mobileIndexOpen}>
      <aside className="course-sidebar" aria-label="Course index">
        <div className="space-y-2 pb-3 border-b border-border/80">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-text-primary">Course progress</span>
            <span className="font-mono text-accent">{completedCount}/{units.length} ({pct}%)</span>
          </div>
          <progress aria-label="Course completion" max={100} value={pct} className="course-progress" />
        </div>
        <ChoiceGroup
          size="sm"
          label="Course block"
          value={block}
          onChange={setBlock}
          className="course-blocks"
          options={BLOCK_OPTIONS}
        />
        <nav className="course-items" aria-label="Course unit list">
          {units.map((u, i) => u.id.startsWith(block) && (
            <button
              type="button"
              key={u.id}
              aria-current={i === index ? 'page' : undefined}
              className="course-item"
              onClick={() => {
                setIndex(i);
                setMobileIndexOpen(false);
              }}
            >
              <span className="course-item-id">{u.id}</span>
              <span className="truncate flex-1">{u.title}</span>
              {u.completed && <Check size={14} className="text-emerald-400 shrink-0" aria-label="Completed" />}
            </button>
          ))}
        </nav>
      </aside>
      <div className="course-main">
        <header className="course-toolbar">
          <button
            type="button"
            className="quiet-button course-mobile-toggle"
            aria-expanded={mobileIndexOpen}
            onClick={() => setMobileIndexOpen(!mobileIndexOpen)}
          >
            <List size={15} />
            <span>{mobileIndexOpen ? 'Back to unit' : `Course index · ${unit.id}`}</span>
          </button>
          <small className="hidden sm:inline">{completedCount} of {units.length} units completed</small>
          <nav aria-label="Course units">
            <button
              type="button"
              className="quiet-button"
              disabled={index === 0}
              onClick={() => {
                const next = index - 1;
                setIndex(next);
                if (units[next]) setBlock(units[next].id[0]);
              }}
            >
              <ChevronLeft size={15} />
              <span>Previous</span>
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={index === units.length - 1}
              onClick={() => {
                const next = index + 1;
                setIndex(next);
                if (units[next]) setBlock(units[next].id[0]);
              }}
            >
              <span>Next unit</span>
              <ChevronRight size={15} />
            </button>
          </nav>
        </header>
        <UnitPractice
          key={unit.id}
          unit={unit}
          onComplete={() => setUnits(rows => rows.map(u => u.id === unit.id ? { ...u, completed: true } : u))}
        />
      </div>
    </div>
  );
}
