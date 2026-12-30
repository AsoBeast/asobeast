import { normalizeText } from '../text';
import { countChars, KEYWORD_FIELD_CHAR_LIMIT } from './limits';

export interface ParsedKeywordField {
  phrases: string[];
  duplicatesRemoved: number;
}

const OTHER_COMMAS = /[，、،､﹐﹑]/gu;

export const withPlainCommas = (text: string): string =>
  text.replace(OTHER_COMMAS, ',');

export function parseKeywordField(text: string): ParsedKeywordField {
  const parts = withPlainCommas(text)
    .split(',')
    .map((part) => normalizeText(part))
    .filter((part) => part.length > 0);
  const phrases = [...new Set(parts)];
  return { phrases, duplicatesRemoved: parts.length - phrases.length };
}

export function keywordFieldChars(phrases: readonly string[]): number {
  return countChars(phrases.join(','));
}

export const fitsKeywordField = (phrases: readonly string[]): boolean =>
  keywordFieldChars(phrases) <= KEYWORD_FIELD_CHAR_LIMIT;

export function packKeywordField(phrases: readonly string[]): string[] {
  const packed: string[] = [];
  for (const phrase of phrases) {
    if (fitsKeywordField([...packed, phrase])) {
      packed.push(phrase);
    }
  }
  return packed;
}
