import { useState } from 'react';
import { groups, guides, usagePosition, type Guide, type UsagePosition } from './model';

interface Props {
  guide: Guide;
  visit: (pos: UsagePosition) => void;
}

export function UsageBrowser({ guide, visit }: Props) {
  const [group, setGroup] = useState(guide.group);
  const [level, setLevel] = useState('All');
  const options = guides.filter(
    (g) => (group === 'All topics' || g.group === group) && (level === 'All' || g.level === level),
  );
  return (
    <>
      <div className="usage-groups" role="group" aria-label="Vocabulary topics">
        {['All topics', ...groups].map((name) => (
          <button type="button" key={name} aria-pressed={name === group} onClick={() => setGroup(name)}>
            {name}
          </button>
        ))}
      </div>
      <div className="grammar-levels" role="group" aria-label="Vocabulary level">
        {['All', 'B2', 'C1', 'C2'].map((l) => (
          <button type="button" key={l} aria-pressed={l === level} onClick={() => setLevel(l)}>
            {l}
          </button>
        ))}
      </div>
      <nav className="grammar-topics" aria-label="Usage guides">
        {options.map((g) => (
          <button
            type="button"
            key={g.id}
            aria-current={g === guide ? 'page' : undefined}
            onClick={() => visit(usagePosition(g))}
          >
            <span>
              {g.title}
              <small>{g.options.map((o) => o.phrase).join(' · ')}</small>
            </span>
            <small>{g.level}</small>
          </button>
        ))}
        {!options.length && (
          <p role="status">
            No matches at this level.{' '}
            <button type="button" onClick={() => setLevel('All')}>
              Show all levels
            </button>
          </p>
        )}
      </nav>
    </>
  );
}
