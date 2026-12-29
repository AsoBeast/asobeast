import { ENGLISH_FUNCTION_WORDS, tokenize } from '../text';
import { contentWordsOf } from './free-words';
import { functionWordTest, TokenTest } from './function-words';
import {
  claimsInTitle,
  claimStart,
  offersFree,
  unprovableClaims,
} from './policy-claims';

const FIRST_PLACE_SIGN = /#\s*1(?![\p{L}\p{N}])/gu;
const WHOLE_NUMBER = /^\p{N}+$/u;
const NUMBER_WORDS: ReadonlySet<string> = new Set([
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'twenty',
  'fifty',
  'hundred',
]);
const CLAIM_PARTNERS: ReadonlySet<string> = new Set([
  'buy',
  'ranked',
  'rated',
  'seller',
  'sellers',
  'selling',
  'trial',
]);
const MIN_WORDS_BEFORE_FREE = 2;

const claimTermsOf = (
  text: string,
  ownNames: readonly string[],
): string[][] => [
  ...(offersFree(text, ownNames) ? [['free']] : []),
  ...unprovableClaims(text, ownNames).map((term) => tokenize(term)),
];

const tiedToClaim = (languages: readonly string[]): TokenTest => {
  const isFunctionWord = functionWordTest(languages);
  return (word) =>
    WHOLE_NUMBER.test(word) ||
    NUMBER_WORDS.has(word) ||
    CLAIM_PARTNERS.has(word) ||
    ENGLISH_FUNCTION_WORDS.has(word) ||
    isFunctionWord(word);
};

interface EdgeCut {
  rest: string[];
  beside: string | undefined;
}

function cutAtEdge(
  words: readonly string[],
  term: readonly string[],
  ownNames: readonly string[],
): EdgeCut | null {
  const start = claimStart(words, term, ownNames);
  if (start === 0) {
    const rest = words.slice(term.length);
    return { rest, beside: rest[0] };
  }
  const closes =
    term[0] === 'free' &&
    start === words.length - 1 &&
    start >= MIN_WORDS_BEFORE_FREE;
  return closes
    ? { rest: words.slice(0, start), beside: words[start - 1] }
    : null;
}

export function withoutClaims(
  keyword: string,
  ownNames: readonly string[] = [],
  languages: readonly string[] = [],
): string {
  if (!claimsInTitle(keyword, ownNames)) return keyword;
  const isTied = tiedToClaim(languages);
  let words = tokenize(keyword.replace(FIRST_PLACE_SIGN, 'number one '));
  for (;;) {
    const terms = claimTermsOf(words.join(' '), ownNames);
    if (terms.length === 0) break;
    const cut = terms
      .map((term) => cutAtEdge(words, term, ownNames))
      .find((edge) => edge !== null);
    if (cut?.beside === undefined || isTied(cut.beside)) return '';
    words = cut.rest;
  }
  const text = words.join(' ');
  return contentWordsOf(text).length > 0 ? text : '';
}
