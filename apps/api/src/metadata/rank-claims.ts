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

const nameOf = (title: string): string => title.split(NAME_END)[0];

const claimsIn = (text: string): string[] =>
  [text, ...titleSegmentsOf(text)].flatMap((part) => unprovableClaims(part));

const openingOf = ([first, second, ...rest]: readonly string[]): string => {
  const required = second === undefined ? [first] : [first, second];
  const optional = rest.reduceRight(
    (tail, word) => `(?:${WORD_GAP}${word}(?!${LETTER_OR_DIGIT})${tail})?`,
    '',
  );
  return `${required.join(WORD_GAP)}(?!${LETTER_OR_DIGIT})${optional}`;
};

function withoutName(text: string, title: string): string {
  const words = tokenize(nameOf(title));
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
  const draft = lowerCase(text.normalize('NFC'));
  const inNames = new Set(ownTitles.map(nameOf).flatMap(claimsIn));
  const besideNames = new Set(claimsIn(ownTitles.reduce(withoutName, draft)));
  const claims = claimsIn(draft).filter(
    (claim) => !inNames.has(claim) || besideNames.has(claim),
  );
  return [...new Set(claims)].map((claim) => ({
    rule: POLICY_TERM,
    severity: 'error',
    message: `App Review may reject "${claim}" as a claim you cannot prove.`,
    offendingText: claim,
  }));
}
