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
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
  'hundred',
  'thousand',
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

export interface ClaimCut {
  text: string;
  readsAlone: boolean;
}

const NOTHING_LEFT: ClaimCut = Object.freeze({ text: '', readsAlone: false });

interface WordCut {
  rest: string[];
  readsAlone: boolean;
}

function cutTerm(
  words: readonly string[],
  start: number,
  length: number,
  isTied: TokenTest,
): WordCut {
  const before = words.slice(0, start);
  const after = words.slice(start + length);
  const opens = before.length === 0 && after.length > 0 && !isTied(after[0]);
  const closes =
    words[start] === 'free' &&
    after.length === 0 &&
    before.length >= MIN_WORDS_BEFORE_FREE &&
    !isTied(before[before.length - 1]);
  return { rest: [...before, ...after], readsAlone: opens || closes };
}

export function cutClaims(
  keyword: string,
  ownNames: readonly string[] = [],
  languages: readonly string[] = [],
): ClaimCut {
  if (!claimsInTitle(keyword, ownNames)) {
    return { text: keyword, readsAlone: true };
  }
  const isTied = tiedToClaim(languages);
  let words = tokenize(keyword.replace(FIRST_PLACE_SIGN, 'number one '));
  let readsAlone = true;
  for (;;) {
    const terms = claimTermsOf(words.join(' '), ownNames);
    if (terms.length === 0) break;
    const cuts = terms
      .map((term) => ({ term, start: claimStart(words, term, ownNames) }))
      .filter(({ start }) => start !== -1)
      .map(({ term, start }) => cutTerm(words, start, term.length, isTied));
    const cut = cuts.find((option) => option.readsAlone) ?? cuts[0];
    if (cut === undefined) return NOTHING_LEFT;
    readsAlone = readsAlone && cut.readsAlone;
    words = cut.rest;
  }
  const text = words.join(' ');
  return contentWordsOf(text).length > 0 ? { text, readsAlone } : NOTHING_LEFT;
}
