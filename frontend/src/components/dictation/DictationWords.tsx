import type {SessionResponseDTO} from '../../api/types';
import type {DisplayToken} from '../../utils/aligner';

interface Props {
  tokens: DisplayToken[];
  matchedDisplayTokens: ReadonlySet<number>;
  wrong?: number;
  isAnswerVisible: boolean;
  isCompleted: boolean;
  session?: SessionResponseDTO | null;
  onSelectWord?: (word: string) => void;
}

export function DictationWords({tokens, matchedDisplayTokens, wrong, isAnswerVisible, isCompleted, session, onSelectWord}: Props) {
  const hintedIndicesSet = new Set(session?.hinted_display_indices);
  return (
    <div
      role="region"
      aria-label="Target sentence word placeholders"
      className="flex flex-wrap gap-2 p-3.5 bg-background/80 rounded-control border border-border/60 min-h-[52px] items-center select-none"
    >
      {tokens.map((token) => {
        if (isAnswerVisible || matchedDisplayTokens.has(token.index)) {
          const colour = isAnswerVisible && !isCompleted
            ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
            : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
          const hover = isAnswerVisible ? 'hover:bg-surface-raised' : 'hover:bg-emerald-500/30 shadow-xs';
          const title = isAnswerVisible
            ? 'Click to inspect British pronunciation and definition'
            : 'Matched! Click to inspect British pronunciation';
          return (
            <button
              type="button"
              key={token.index}
              data-word-chip="true"
              onClick={() => onSelectWord?.(token.text)}
              title={title}
              className={`px-2.5 py-1 rounded border text-xs font-mono font-semibold transition cursor-pointer ${colour} ${hover}`}
            >
              {token.text}
            </button>
          );
        }

        if (hintedIndicesSet.has(token.index)) {
          const cleanText = token.text.replace(/[^\w]/g, '');
          const firstChar = cleanText.length > 0 ? cleanText[0] : token.text[0];
          const prefix = session?.hinted_prefixes?.[token.index] || firstChar;
          const remainderDashes = '-'.repeat(Math.max(0, Math.min(8, token.text.length - prefix.length)));

          return (
            <span
              key={token.index}
              aria-label={`Word hint: starts with ${prefix}`}
              className="px-2.5 py-1 rounded text-xs font-mono font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/40 tracking-wider"
            >
              {prefix}{remainderDashes}
            </span>
          );
        }

        const dashCount = Math.min(8, Math.max(2, token.text.length));
        const placeholderDashes = '-'.repeat(dashCount);

        return (
          <span
            key={token.index}
            aria-label={wrong === token.index ? `Word ${token.index + 1}: check this word` : undefined}
            style={wrong === token.index ? { borderColor: '#f87171', color: '#f87171' } : undefined}
            className="px-2.5 py-1 rounded text-xs font-mono text-slate-500 tracking-wider bg-surface/50 border border-border/40 select-none"
          >
            {placeholderDashes}
          </span>
        );
      })}
    </div>
  );
}
