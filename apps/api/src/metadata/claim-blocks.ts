import {
  MetadataField,
  namesPrice,
  offersFree,
  PlacementBlock,
  promisesNoAds,
  tokenize,
  unprovableClaims,
} from '@asobeast/shared';

export const PRICE_TERM = 'price-term';
export const POLICY_TERM = 'policy-term';
export const ADS_CLAIM = 'ads-claim';

const RANK_CLAIM_FREE_FIELDS: ReadonlySet<MetadataField> = new Set([
  'title',
  'subtitle',
  'shortDescription',
]);

export interface ClaimSubject {
  field: MetadataField;
  keyword: string;
  words: string;
  current: string;
  paid: boolean;
  adFree: boolean;
  ownNames: readonly string[];
}

const writesTerm = (words: string, term: string): boolean => {
  const written = new Set(tokenize(words));
  return tokenize(term).some((word) => written.has(word));
};

const completesTerm = (
  { words, current }: ClaimSubject,
  term: string,
): boolean => {
  const held = new Set(tokenize(`${current} ${words}`));
  return (
    writesTerm(words, term) && tokenize(term).every((word) => held.has(word))
  );
};

const writesPrice = ({
  field,
  keyword,
  words,
  paid,
  ownNames,
}: ClaimSubject): boolean =>
  namesPrice(words)
    ? paid || field !== 'description'
    : paid && offersFree(keyword, ownNames) && writesTerm(words, 'free');

const writesUnprovableClaim = (subject: ClaimSubject): boolean =>
  RANK_CLAIM_FREE_FIELDS.has(subject.field) &&
  [subject.keyword, subject.words]
    .flatMap((text) => unprovableClaims(text, subject.ownNames))
    .some((term) => completesTerm(subject, term));

const writesUnconfirmedNoAds = ({
  field,
  keyword,
  adFree,
}: ClaimSubject): boolean =>
  !adFree && field !== 'keywordField' && promisesNoAds(keyword);

export interface ListingBacking {
  paid: boolean;
  adFree: boolean;
  ownNames: readonly string[];
}

export const backsKeyword = (
  { paid, adFree, ownNames }: ListingBacking,
  keyword: string,
): boolean =>
  !(paid && offersFree(keyword, ownNames)) &&
  (adFree || !promisesNoAds(keyword));

export function claimBlock(subject: ClaimSubject): PlacementBlock | null {
  if (writesUnconfirmedNoAds(subject)) return ADS_CLAIM;
  if (writesPrice(subject)) return PRICE_TERM;
  return writesUnprovableClaim(subject) ? POLICY_TERM : null;
}
