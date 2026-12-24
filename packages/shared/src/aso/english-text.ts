import { ENGLISH_FUNCTION_WORDS, tokenize } from '../text';
import { FUNCTION_WORDS } from './function-words';

const ENGLISH_MIN_SHARE = 0.14;
const ACCENTED_MAX_SHARE = 0.03;
const LETTER = /\p{L}/gu;
const LATIN_LETTER = /\p{Script=Latin}/gu;
const PLAIN_LETTER = /[a-z]/giu;

const matches = (text: string, pattern: RegExp): number =>
  text.match(pattern)?.length ?? 0;

function usesEnglishLetters(text: string): boolean {
  const latin = matches(text, LATIN_LETTER);
  const accented = latin - matches(text, PLAIN_LETTER);
  return (
    latin > 0 &&
    latin * 2 > matches(text, LETTER) &&
    accented <= latin * ACCENTED_MAX_SHARE
  );
}

const listedIn = (
  tokens: readonly string[],
  words: ReadonlySet<string>,
): number => tokens.filter((token) => words.has(token)).length;

export function readsAsEnglish(
  text: string,
  languages: readonly string[] = [],
): boolean {
  if (!usesEnglishLetters(text)) return false;
  const tokens = tokenize(text);
  const english = listedIn(tokens, ENGLISH_FUNCTION_WORDS);
  const other = Math.max(
    ...Object.values(FUNCTION_WORDS).map((words) => listedIn(tokens, words)),
  );
  if (english < other) return false;
  return (
    languages.length === 0 ||
    languages.includes('en') ||
    english >= tokens.length * ENGLISH_MIN_SHARE
  );
}
