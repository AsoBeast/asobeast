import { Store } from '@prisma/client';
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

const VISIBLE_STRONG_FIELDS: ReadonlySet<MetadataField> = new Set([
  'title',
  'subtitle',
]);

export interface ClaimSubject {
  store: Store;
  field: MetadataField;
  keyword: string;
  words: string;
  paid: boolean;
  adFree: boolean;
  ownNames: readonly string[];
}

const writesTerm = (words: string, term: string): boolean => {
  const written = new Set(tokenize(words));
  return tokenize(term).some((word) => written.has(word));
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

const writesUnprovableClaim = ({
  store,
  field,
  keyword,
  words,
  ownNames,
}: ClaimSubject): boolean =>
  store === Store.APP_STORE &&
  VISIBLE_STRONG_FIELDS.has(field) &&
  unprovableClaims(keyword, ownNames).some((term) => writesTerm(words, term));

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
