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

export interface ClaimCut {
  text: string;
  readsAlone: boolean;
}

const NOTHING_LEFT: ClaimCut = Object.freeze({ text: '', readsAlone: false });

interface EdgeCut {
  rest: string[];
  readsAlone: boolean;
}

function cutAtEdge(
  words: readonly string[],
  start: number,
  length: number,
  isTied: TokenTest,
): EdgeCut | null {
  if (start === 0) {
    const rest = words.slice(length);
    return { rest, readsAlone: rest.length > 0 && !isTied(rest[0]) };
  }
  const closes = words[start] === 'free' && start === words.length - 1;
  if (!closes) return null;
  return {
    rest: words.slice(0, start),
    readsAlone: start >= MIN_WORDS_BEFORE_FREE && !isTied(words[start - 1]),
  };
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
    const cut = terms
      .map((term) =>
        cutAtEdge(
          words,
          claimStart(words, term, ownNames),
          term.length,
          isTied,
        ),
      )
      .find((edge) => edge !== null);
    if (cut === undefined) return NOTHING_LEFT;
    readsAlone = readsAlone && cut.readsAlone;
    words = cut.rest;
  }
  const text = words.join(' ');
  return contentWordsOf(text).length > 0 ? { text, readsAlone } : NOTHING_LEFT;
}
