import type { ReactNode } from 'react';

// Keep token order so moving "only" is visible even when both sentences use the same words.
function commonWords(first: string, second: string) {
  const tokens = (sentence: string) => sentence.match(/[\p{L}\p{N}’'-]+/gu) ?? [];
  const a = tokens(first),
    b = tokens(second);
  const sizes = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  const same = (i: number, j: number) => a[i].toLowerCase() === b[j].toLowerCase();
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      sizes[i][j] = same(i - 1, j - 1) ? 1 + sizes[i - 1][j - 1] : Math.max(sizes[i - 1][j], sizes[i][j - 1]);
    }
  }
  const common = [new Set<number>(), new Set<number>()];
  let i = a.length,
    j = b.length;
  while (i && j) {
    if (same(i - 1, j - 1)) {
      common[0].add(--i);
      common[1].add(--j);
    } else if (sizes[i - 1][j] > sizes[i][j - 1]) i--;
    else j--;
  }
  return common;
}

function highlightChanges(text: string, common: Set<number>) {
  const marks: ReactNode[] = [];
  const words = [...text.matchAll(/[\p{L}\p{N}’'-]+/gu)];
  let cursor = 0;
  for (let i = 0; i < words.length; i++) {
    if (common.has(i)) continue;
    const start = words[i].index!;
    while (i + 1 < words.length && !common.has(i + 1)) i++;
    const end = words[i].index! + words[i][0].length;
    marks.push(text.slice(cursor, start), <mark key={i}>{text.slice(start, end)}</mark>);
    cursor = end;
  }
  return [...marks, text.slice(cursor)];
}

export function CompareExamples({
  first,
  second,
  highlight,
  columns = false,
}: {
  first: string;
  second: string;
  highlight: boolean;
  columns?: boolean;
}) {
  const common = highlight ? commonWords(first, second) : undefined;
  const compare = common && common[0].size > 0;
  const a = compare ? highlightChanges(first, common[0]) : first;
  const b = compare ? highlightChanges(second, common[1]) : second;
  return columns ? (
    <div className="grammar-pair">
      <blockquote>{a}</blockquote>
      <blockquote>{b}</blockquote>
    </div>
  ) : (
    <blockquote>
      {a}
      <br />
      {b}
    </blockquote>
  );
}
