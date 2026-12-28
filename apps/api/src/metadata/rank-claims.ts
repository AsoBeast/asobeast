import {
  LintIssue,
  lowerCase,
  titleSegmentsOf,
  tokenize,
  unprovableClaims,
} from '@asobeast/shared';
import { POLICY_TERM } from './claim-blocks';

const NAME_END = /[:|•,]|\s[-–—]\s/u;
const LETTER_OR_DIGIT = String.raw`[\p{L}\p{M}\p{N}]`;
const WORD_GAP = String.raw`[^\p{L}\p{M}\p{N}]+`;
const NAME_BREAK = ' | ';

const nameWordsOf = (title: string): string[] =>
  tokenize(title.split(NAME_END)[0]);

const openingOf = ([first, second, ...rest]: readonly string[]): string => {
  const required = second === undefined ? [first] : [first, second];
  const optional = rest.reduceRight(
    (tail, word) => `(?:${WORD_GAP}${word}(?!${LETTER_OR_DIGIT})${tail})?`,
    '',
  );
  return `${required.join(WORD_GAP)}(?!${LETTER_OR_DIGIT})${optional}`;
};

function withoutName(text: string, title: string): string {
  const words = nameWordsOf(title);
  if (words.length === 0) return text;
  const name = new RegExp(`(?<!${LETTER_OR_DIGIT})${openingOf(words)}`, 'gu');
  return text
    .split(NAME_END)
    .map((part) => part.replace(name, NAME_BREAK))
    .join(NAME_BREAK);
}

export function rankClaimIssues(
  text: string,
  ownTitles: readonly string[] = [],
): LintIssue[] {
  const judged = ownTitles.reduce(
    withoutName,
    lowerCase(text.normalize('NFC')),
  );
  const claims = [judged, ...titleSegmentsOf(judged)].flatMap((part) =>
    unprovableClaims(part),
  );
  return [...new Set(claims)].map((claim) => ({
    rule: POLICY_TERM,
    severity: 'error',
    message: `App Review may reject "${claim}" as a claim you cannot prove.`,
    offendingText: claim,
  }));
}
