import { tokenize } from '../text';
import { contentWordsOf } from './free-words';
import {
  claimsInTitle,
  claimStart,
  offersFree,
  unprovableClaims,
} from './policy-claims';

const FIRST_PLACE_SIGN = /#\s*1(?![\p{L}\p{N}])/gu;
const RANKED_TERMS: ReadonlySet<string> = new Set(['best', 'top']);
const RANKING_SIZE = /^\d{1,3}$/u;

const claimTermsOf = (
  text: string,
  ownNames: readonly string[],
): string[][] => [
  ...(offersFree(text, ownNames) ? [['free']] : []),
  ...unprovableClaims(text, ownNames).map((term) => tokenize(term)),
];

function withoutTermAt(
  words: readonly string[],
  term: readonly string[],
  start: number,
): string[] {
  const end = start + term.length;
  const sized =
    RANKED_TERMS.has(term.join(' ')) && RANKING_SIZE.test(words[end] ?? '');
  return [...words.slice(0, start), ...words.slice(sized ? end + 1 : end)];
}

export function withoutClaims(
  keyword: string,
  ownNames: readonly string[] = [],
): string {
  if (!claimsInTitle(keyword, ownNames)) return keyword;
  let words = tokenize(keyword.replace(FIRST_PLACE_SIGN, 'number one '));
  for (;;) {
    const [term] = claimTermsOf(words.join(' '), ownNames);
    if (term === undefined) break;
    const start = claimStart(words, term, ownNames);
    if (start === -1) return '';
    words = withoutTermAt(words, term, start);
  }
  const text = words.join(' ');
  return contentWordsOf(text).length > 0 ? text : '';
}
