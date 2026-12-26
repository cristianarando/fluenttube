import { useState } from 'react';
import { Bookmark, BookmarkCheck, PenLine, Zap } from 'lucide-react';
import { guideById, usagePosition } from '../usage/model';
import { lessonById, type Destination } from '../navigation';
import type { Study } from './useStudy';

export function StudyActions({ topic, study, start }: { topic: string; study: Study; start: () => void }) {
  const example = study.examples[topic] ?? '';
  const saved = study.saved.includes(topic);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(example);
  const guide = guideById.get(topic);
  return (
    <>
      <div className="study-actions">
        <button type="button" className="study-primary" onClick={start}>
          <Zap size={15} />
          {guide ? 'Practise these expressions' : 'Practise this lesson'}
        </button>
        <button type="button" aria-pressed={saved} onClick={() => study.toggle(topic)}>
          {saved ? <BookmarkCheck size={15} /> : <Bookmark size={15} />} {saved ? 'Saved' : 'Save topic'}
        </button>
        <button type="button" aria-expanded={editing} onClick={() => setEditing(!editing)}>
          <PenLine size={15} />
          {example ? 'Edit example' : 'Write an example'}
        </button>
      </div>
      {editing ? (
        <form
          className="study-example"
          onSubmit={(e) => {
            e.preventDefault();
            if (!draft.trim()) return;
            study.example(topic, draft);
            setDraft(draft.trim());
            setEditing(false);
          }}
        >
          <label>
            Your own example
            <textarea
              autoFocus
              rows={2}
              value={draft}
              maxLength={500}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={
                guide ? 'Use one of the expressions in a sentence.' : 'Use this structure in a new context.'
              }
            />
          </label>
          <small>Stored in this browser only · {draft.length}/500</small>
          <div className="study-actions">
            <button type="submit" className="study-primary" disabled={!draft.trim()}>
              Save example
            </button>
            <button
              type="button"
              onClick={() => {
                setDraft(example);
                setEditing(false);
              }}
            >
              Cancel
            </button>
            {example && (
              <button
                type="button"
                onClick={() => {
                  study.example(topic, '');
                  setDraft('');
                  setEditing(false);
                }}
              >
                Delete example
              </button>
            )}
          </div>
        </form>
      ) : (
        example && (
          <div className="study-example">
            <small>Your own example</small>
            <p>{example}</p>
          </div>
        )
      )}
    </>
  );
}

export function SavedBrowser({ study, visit }: { study: Study; visit: (pos: Destination) => void }) {
  const topics = [...new Set([...study.saved, ...Object.keys(study.examples)])];
  return (
    <nav className="grammar-topics" aria-label="Saved topics and examples">
      {topics.map((id) => {
        const guide = guideById.get(id);
        const lesson = lessonById.get(id);
        return (
          <button
            key={id}
            onClick={() => visit(guide ? usagePosition(guide) : { id, section: 'form', offset: 0 })}
          >
            <span>
              {guide?.title ?? lesson?.title}
              <small>{study.examples[id] ?? guide?.group ?? 'Grammar'}</small>
            </span>
            <small>{guide?.level ?? lesson?.level}</small>
          </button>
        );
      })}
      {!topics.length && <p role="status">Saved topics and your own examples will appear here.</p>}
    </nav>
  );
}
