import { searchKey } from '@asobeast/shared';

const STROKE_LETTERS: ReadonlyMap<string, string> = new Map([
  ['đ', 'd'],
  ['ł', 'l'],
  ['ø', 'o'],
  ['ð', 'd'],
  ['ħ', 'h'],
  ['ı', 'i'],
  ['ß', 'ss'],
  ['æ', 'ae'],
  ['œ', 'oe'],
]);

export const spellingKey = (text: string): string =>
  [...searchKey(text)]
    .map((letter) => STROKE_LETTERS.get(letter) ?? letter)
    .join('');
