import { useState, type ReactNode } from 'react';
import { ArrowUpRight, ArrowRight, Columns2 } from 'lucide-react';
import { lessonById, wordById, type Destination } from '../navigation';
import { wordPosition } from '../patterns/model';
import { splitGap } from '../practice/model';
import { type Guide, guides, usagePosition } from './model';

interface Props {
  guide: Guide;
  focus: string;
  visit: (pos: Destination) => void;
  actions: ReactNode;
}

const patterns = new Map([...wordById.values()].map((w) => [w.word, w]));

export function UsageArticle({ guide, focus, visit, actions }: Props) {
  const [compare, setCompare] = useState(true);
  const lesson = lessonById.get(guide.lesson)!;
  const application = splitGap(guide.application.sentence);
  const others = guides.filter((g) => g.group === guide.group);
  const next = others[(others.indexOf(guide) + 1) % others.length];
  const options = [...guide.options].sort((a, b) => Number(b.phrase === focus) - Number(a.phrase === focus));
  return (
    <article className="grammar-article usage-article" aria-label={guide.title}>
      <div className="usage-tools">
        <div className="grammar-meta">
          <span>{guide.level}</span>
          {guide.group}
        </div>
        <button type="button" aria-pressed={compare} onClick={() => setCompare(!compare)}>
          <Columns2 size={15} />
          Compare wording
        </button>
      </div>
      <h2>{guide.title}</h2>
      <p className="grammar-lead">{guide.focus}</p>
      {actions}
      <div className="usage-options">
        {options.map((o, i) => {
          const { before, answer, after } = splitGap(o.example);
          const plain = splitGap(o.plain);
          const entry = patterns.get(o.phrase);
          return (
            <div className="usage-option" key={o.phrase} data-match={focus === o.phrase}>
              <div className="usage-heading">
                <span aria-hidden="true">0{i + 1}</span>
                <h3>{o.phrase}</h3>
                <small>{o.register}</small>
              </div>
              <p className="usage-purpose">{o.when}</p>
              <div className="usage-example">
                {compare && (
                  <div className="usage-plain">
                    <span className="sr-only">Alternative wording. </span>
                    {plain.before}
                    <em>{plain.answer}</em>
                    {plain.after}
                  </div>
                )}
                <blockquote>
                  {compare && <ArrowRight size={16} aria-hidden="true" />}
                  {before}
                  <mark>{answer}</mark>
                  {after}
                </blockquote>
              </div>
              <p>{o.note}</p>
              {entry && (
                <button className="usage-link" type="button" onClick={() => visit(wordPosition(entry))}>
                  {o.phrase} · Form and usage <ArrowUpRight size={14} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="usage-grammar">
        <div className="grammar-meta">
          <span>{lesson.level}</span>Grammar in context
        </div>
        <blockquote>
          {application.before}
          <mark>{application.answer}</mark>
          {application.after}
        </blockquote>
        <button
          className="grammar-inline"
          onClick={() => visit({ id: lesson.id, section: 'form', offset: 0 })}
        >
          {lesson.title}
        </button>
      </div>
      <footer className="pattern-links">
        <div>
          <b>Next in {guide.group.toLowerCase()}</b>
          <button className="grammar-inline" onClick={() => visit(usagePosition(next))}>
            {next.title}
          </button>
        </div>
      </footer>
    </article>
  );
}
