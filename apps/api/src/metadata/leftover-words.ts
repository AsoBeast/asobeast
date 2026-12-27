import { ENGLISH_FUNCTION_WORDS, tokenize } from '@asobeast/shared';

const LONE_CHARACTER = /^[\p{Script=Latin}\p{N}]$/u;
const NAMES_A_THING: ReadonlySet<string> = new Set(['will']);
const SITE_ENDINGS: ReadonlySet<string> = new Set(['com', 'net', 'org']);

const saysNothingAlone = (word: string): boolean =>
  (ENGLISH_FUNCTION_WORDS.has(word) && !NAMES_A_THING.has(word)) ||
  LONE_CHARACTER.test(word) ||
  SITE_ENDINGS.has(word);

export const areLeftoverWords = (
  added: string,
  content: readonly string[],
): boolean => {
  const words = tokenize(added);
  return words.length < content.length && words.every(saysNothingAlone);
};
