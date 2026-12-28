import { listingSegments } from '../listing-segments';
import { normalizeText, tokenize } from '../text';
import { contentWordsOf } from './free-words';
import { namesTheApp, opensWithOwnName } from './own-names';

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
const COMPOUND_HEADS: Readonly<Record<string, ReadonlySet<string>>> = {
  free: new Set([
    'ad',
    'ads',
    'alcohol',
    'caffeine',
    'carb',
    'commission',
    'cruelty',
    'dairy',
    'debt',
    'distraction',
    'duty',
    'egg',
    'fat',
    'gluten',
    'grain',
    'guilt',
    'hand',
    'hands',
    'hassle',
    'interest',
    'lactose',
    'nicotine',
    'nut',
    'risk',
    'royalty',
    'smoke',
    'soy',
    'stress',
    'sugar',
    'tax',
    'toll',
    'wheat',
    'worry',
  ]),
  top: new Set([
    'crop',
    'desk',
    'halter',
    'hill',
    'lap',
    'mountain',
    'roof',
    'table',
    'tank',
    'tree',
    'tube',
  ]),
};
const HYPHEN_COMPOUND = 'free';
const FIXED_PHRASES: Readonly<Record<string, ReadonlySet<string>>> = {
  best: new Set(['friend', 'friends', 'man', 'western']),
  top: new Set(['down', 'gear', 'hat', 'model', 'secret', 'spin', 'up']),
  free: new Set([
    'diving',
    'fall',
    'hand',
    'kick',
    'kicks',
    'range',
    'running',
    'spirit',
    'style',
    'throw',
    'throws',
    'will',
  ]),
};
const RANK_CLAIM = /#\s*1(?!\d)/;
const DISCOUNT_CLAIM = /\p{N}+\s?%[\s-]?off(?![\p{L}\p{N}])/iu;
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

const opensFixedPhrase = (term: string, { after }: Occurrence): boolean =>
  after !== undefined && FIXED_PHRASES[term]?.has(after) === true;

const endsCompound = (
  term: string,
  { before, hyphenated }: Occurrence,
): boolean =>
  (term === HYPHEN_COMPOUND && hyphenated) ||
  (before !== undefined && COMPOUND_HEADS[term]?.has(before) === true);

interface ClaimContext {
  field: PolicyField;
  segments: readonly string[];
  nameSegment: number | null;
  ownNames: readonly string[];
}

const opensAppName = (
  { before, segment }: Occurrence,
  { segments, ownNames }: ClaimContext,
): boolean =>
  before === undefined && opensWithOwnName(segments[segment], ownNames);

function wordClaim(
  term: string,
  occurrence: Occurrence,
  context: ClaimContext,
): boolean {
  if (endsCompound(term, occurrence) || opensFixedPhrase(term, occurrence)) {
    return false;
  }
  if (claimNeighbour(occurrence.before) || claimNeighbour(occurrence.after)) {
    return true;
  }
  return (
    context.field === 'title' &&
    TITLE_CLAIM_WORDS.has(term) &&
    occurrence.segment !== context.nameSegment &&
    !opensAppName(occurrence, context)
  );
}

const claimSegments = (text: string): string[] =>
  listingSegments(text.normalize('NFC')).filter(
    (segment) => tokenize(segment).length > 0,
  );

function wordClaims(
  segments: string[],
  field: PolicyField,
  ownNames: readonly string[],
): PolicyClaim[] {
  const context: ClaimContext = {
    field,
    segments,
    nameSegment: segments.length > 1 ? 0 : null,
    ownNames,
  };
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
              wordClaim(term, occurrence, context),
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
  const ownName =
    field === 'title' && segments.length === 1 && namesTheApp(text, ownNames);
  const figures =
    field === 'title' ? [RANK_CLAIM, DISCOUNT_CLAIM] : [RANK_CLAIM];
  return [
    ...(ownName ? [] : wordClaims(segments, field, ownNames)),
    ...phraseClaims(text),
    ...figures
      .flatMap((figure) => figure.exec(text)?.[0] ?? [])
      .map((term) => ({ term, claim: true })),
  ];
}

const claimedTerms = (keyword: string, ownNames: readonly string[]): string[] =>
  policyClaims(keyword, 'title', ownNames)
    .filter(({ claim }) => claim)
    .map(({ term }) => term.replace(/\s+(?=1$)/, ''));

export const offersFree = (
  keyword: string,
  ownNames: readonly string[] = [],
): boolean => claimedTerms(keyword, ownNames).includes('free');

export const UNPROVABLE_TERMS = ['best', 'top', 'number one', '#1'] as const;

const UNPROVABLE: ReadonlySet<string> = new Set(UNPROVABLE_TERMS);

const RANKED_FIRST =
  /(?<![\p{L}\p{N}])(?:number|no)\.?\s*1(?![\p{L}\p{N}]|\s*(?:to|-|\u2013)\s*\d|\s+\d+(?![\p{L}\p{N}]))/iu;

const firstPlaceClaims = (keyword: string): string[] => {
  const claim = RANKED_FIRST.exec(keyword)?.[0];
  return claim === undefined ? [] : [tokenize(claim).join(' ')];
};

export const unprovableClaims = (
  keyword: string,
  ownNames: readonly string[] = [],
): string[] => [
  ...claimedTerms(keyword, ownNames).filter((term) => UNPROVABLE.has(term)),
  ...firstPlaceClaims(keyword),
];

export const claimsInTitle = (
  keyword: string,
  ownNames: readonly string[] = [],
): boolean =>
  offersFree(keyword, ownNames) ||
  unprovableClaims(keyword, ownNames).length > 0;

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

const claimStart = (
  words: readonly string[],
  term: readonly string[],
  ownNames: readonly string[],
): number => {
  const context: ClaimContext = {
    field: 'title',
    segments: [words.join(' ')],
    nameSegment: null,
    ownNames,
  };
  return words.findIndex(
    (_, start) =>
      term.every((word, offset) => words[start + offset] === word) &&
      (!CLAIM_WORDS.has(term[0]) ||
        wordClaim(
          term[0],
          {
            before: words[start - 1],
            after: words[start + 1],
            segment: 0,
            hyphenated: false,
          },
          context,
        )),
  );
};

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
