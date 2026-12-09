import { listingSegments } from '../listing-segments';
import { normalizeText, tokenize } from '../text';
import { namesTheApp } from './own-names';

export type PolicyField = 'title' | 'shortDescription';

export interface PolicyClaim {
  term: string;
  claim: boolean;
}

const PLAY_CLAIM_WORDS = [
  'best',
  'top',
  'free',
  'new',
  'discount',
  'sale',
] as const;
const PLAY_CLAIM_PHRASES = ['number one'] as const;
const PLAY_CALL_TO_ACTION_TERMS = [
  'download now',
  'install now',
  'play now',
  'update now',
  'get it now',
] as const;
export const PLAY_POLICY_TERMS = [
  ...PLAY_CLAIM_WORDS,
  ...PLAY_CLAIM_PHRASES,
  ...PLAY_CALL_TO_ACTION_TERMS,
] as const;

const CLAIM_WORDS: ReadonlySet<string> = new Set(PLAY_CLAIM_WORDS);
const TITLE_CLAIM_WORDS: ReadonlySet<string> = new Set(['best', 'top', 'free']);
const CLAIM_NEIGHBOURS: ReadonlySet<string> = new Set([
  'off',
  'percent',
  'price',
  'prices',
  'deal',
  'deals',
  'now',
  'today',
]);
const COMPOUND_FREE = 'free';
const RANK_CLAIM = /#\s?1(?!\d)/;
const DIGIT = /\p{N}/u;
const HYPHENATED = /\p{L}-$/u;

interface Occurrence {
  before: string | undefined;
  after: string | undefined;
  segment: number;
  hyphenated: boolean;
}

const termPattern = (term: string): RegExp =>
  new RegExp(
    String.raw`(?<![\p{L}\p{M}\p{N}])${term}(?![\p{L}\p{M}\p{N}])`,
    'giu',
  );

const occurrencesIn = (
  segment: string,
  index: number,
  term: string,
): Occurrence[] =>
  [...segment.matchAll(termPattern(term))].map((match) => {
    const head = segment.slice(0, match.index);
    return {
      before: tokenize(head).at(-1),
      after: tokenize(segment.slice(match.index + term.length))[0],
      segment: index,
      hyphenated: HYPHENATED.test(head),
    };
  });

const claimNeighbour = (token: string | undefined): boolean =>
  token !== undefined &&
  (DIGIT.test(token) || CLAIM_WORDS.has(token) || CLAIM_NEIGHBOURS.has(token));

function wordClaim(
  term: string,
  occurrence: Occurrence,
  nameSegment: number | null,
  field: PolicyField,
): boolean {
  if (term === COMPOUND_FREE && occurrence.hyphenated) return false;
  if (claimNeighbour(occurrence.before) || claimNeighbour(occurrence.after)) {
    return true;
  }
  return (
    field === 'title' &&
    TITLE_CLAIM_WORDS.has(term) &&
    occurrence.segment !== nameSegment
  );
}

const claimSegments = (text: string): string[] =>
  listingSegments(text.normalize('NFC')).filter(
    (segment) => tokenize(segment).length > 0,
  );

function wordClaims(segments: string[], field: PolicyField): PolicyClaim[] {
  const nameSegment = segments.length > 1 ? 0 : null;
  return PLAY_CLAIM_WORDS.flatMap((term) => {
    const occurrences = segments.flatMap((segment, index) =>
      occurrencesIn(segment, index, term),
    );
    return occurrences.length === 0
      ? []
      : [
          {
            term,
            claim: occurrences.some((occurrence) =>
              wordClaim(term, occurrence, nameSegment, field),
            ),
          },
        ];
  });
}

const phraseClaims = (text: string): PolicyClaim[] => {
  const normalized = ` ${normalizeText(text)} `;
  return [...PLAY_CLAIM_PHRASES, ...PLAY_CALL_TO_ACTION_TERMS]
    .filter((term) => normalized.includes(` ${term} `))
    .map((term) => ({ term, claim: true }));
};

export function policyClaims(
  text: string,
  field: PolicyField,
  ownNames: readonly string[] = [],
): PolicyClaim[] {
  const segments = claimSegments(text);
  if (
    field === 'title' &&
    segments.length === 1 &&
    namesTheApp(text, ownNames)
  ) {
    return [];
  }
  const rank = RANK_CLAIM.exec(text);
  return [
    ...wordClaims(segments, field),
    ...phraseClaims(text),
    ...(rank ? [{ term: rank[0], claim: true }] : []),
  ];
}
