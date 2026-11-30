import {normalizeText, type NormalizedText} from '../../utils/aligner';

type Tokens = Pick<NormalizedText, 'display_tokens' | 'canonical_tokens'>;

export function practiceTokens(text: string): Tokens {
  try {
    return normalizeText(text, false);
  } catch {
    return {display_tokens: [], canonical_tokens: []};
  }
}

export function matchDraftPrefix(draft: string, input: Tokens, target: Tokens) {
  // The final word is provisional until the learner types a separator.
  const complete = /[\s.,!?;:]$/.test(draft);
  const words = complete ? input.display_tokens : input.display_tokens.slice(0, -1);
  const count = words.reduce((length, token) => length + token.canonical_indices.length, 0);
  let prefix = 0;
  while (prefix < count && prefix < target.canonical_tokens.length &&
         input.canonical_tokens[prefix].value === target.canonical_tokens[prefix].value) prefix++;
  const matched = new Set(target.display_tokens.filter(t => t.canonical_indices.every(i => i < prefix)).map(t => t.index));
  const wrong = prefix < count ? target.display_tokens.find(t => t.canonical_indices.includes(prefix))?.index : undefined;
  const extra = count > target.canonical_tokens.length && prefix === target.canonical_tokens.length;
  return {matched, wrong, extra};
}
