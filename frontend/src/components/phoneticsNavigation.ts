import { createContext } from 'react';

export interface WordReading { word: string; ipa: string }
export const OpenWordAtlas = createContext<((reading?: WordReading) => void) | null>(null);

// Match whole chart entries first: /dʒ/, /iː/ and /aɪ/ are single choices.
// Keep unfamiliar symbols visible instead of substituting a different sound.
export function splitReading(ipa: string, inventory: string[]) {
  const symbols = [...inventory].sort((a,b) => b.length-a.length);
  let rest = ipa.normalize('NFC').replace(/^\/|\/$/g,'').replace(/g/g,'ɡ');
  const tokens: string[] = [];
  while (rest) {
    const token = symbols.find(s => s && rest.startsWith(s)) ?? Array.from(rest)[0];
    tokens.push(token);
    rest = rest.slice(token.length);
  }
  return tokens;
}

export const readingNotes: Record<string, {lesson?: string; note: string}> = {
  'ɹ': {lesson:'r', note:'The dictionary writes the English approximant as ɹ. The course uses broad /r/.'},
  'ɛ': {lesson:'dress', note:'This dictionary writes the DRESS vowel as ɛ. The course chart uses e.'},
  'ɛə': {lesson:'square', note:'The dictionary uses ɛə for a traditional SQUARE reading. The chart uses eə.'},
  'ɐ': {lesson:'strut', note:'A central open vowel. Compare the STRUT guide for the course convention.'},
  'i': {note:'The final unstressed vowel in happy is close and front. Keep it light as you say the last syllable.'},
  'ɔ': {note:'An open-mid back rounded vowel. This reading has no length mark.'},
  'ɑ': {note:'An open back unrounded vowel. This reading has no length mark.'},
  '̃': {note:'The tilde marks nasalisation of the preceding vowel.'},
  'x': {note:'A voiceless velar fricative, heard in some pronunciations of loch.'},
  'ɬ': {note:'A voiceless lateral fricative found in Welsh names and loanwords.'},
};
