import { Store } from '@prisma/client';
import {
  AppStoreLocalization,
  defaultLocalizationIn,
  KeywordClass,
  parseKeywordField,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { keywordActionFingerprint } from '../action-fingerprint';
import {
  ListingTexts,
  LocalizedTexts,
  relevanceText,
} from '../../apps/listing-texts';
import { contentWords } from '../../keywords/brand-words';
import {
  brandProfileOf,
  classifyKeyword,
  profileForListing,
} from '../../keywords/keyword-class';
import {
  editedFields,
  ListingDraftTexts,
  withDraft,
} from '../../metadata/draft-coverage';
import { CoverageSources } from '../../metadata/keyword-coverage-judge';
import { marketPlacements } from '../../metadata/keyword-placements';
import {
  actionCoverageOf,
  buildListingAudit,
  ListingAuditInputs,
} from '../../metadata/listing-audit-builder';
import { fieldPhrases } from '../../metadata/listing-surfaces';
import { SerpLeader } from '../../scoring/score-signals';
import { ActionContext, ActionRankingDay } from '../action-context';
import { ActionMarketMetadata } from '../action-market-metadata';
import { withDraftedMarket } from '../action-preview';
import {
  actionContext,
  contextApp,
  trackedKeyword,
} from '../rules/rule-context.fixture';
import { VOLATILITY_THRESHOLD } from '../rules/serp-volatility';

export const CASE_APP_ID = 'app_1';
export const CASE_STORE_APP_ID = 'own-app';
const DAY_MS = 86_400_000;

export interface CaseKeyword {
  text: string;
  position?: number | null;
  daysInBand?: number;
  opportunity?: number;
  volume?: number;
  relevance?: number;
  keywordClass?: KeywordClass;
  possibleBrand?: boolean;
  search?: { relevance?: number; leaders: SerpLeader[] };
}

export interface CaseLocalization {
  localization: AppStoreLocalization;
  title: string;
  subtitle: string;
}

export interface CaseMarket {
  country: string;
  keywords: CaseKeyword[];
}

export interface ListingCase {
  store: Store;
  country: string;
  appName: string;
  developer?: string;
  title: string;
  subtitle?: string;
  shortDescription?: string;
  description?: string;
  price?: number;
  adFree?: boolean;
  keywordField?: string;
  keywords: CaseKeyword[];
  competitorNames?: string[];
  ownNames?: string[];
  provenName?: string;
  volatileKeywords?: string[];
  moved?: string[];
  localized?: CaseLocalization;
  market?: CaseMarket;
}

export const caseKeywordId = (text: string): string => `kw_${text}`;

export const marketKeywordId = (country: string, text: string): string =>
  `kw_${country}_${text}`;

const judgedApp = (listing: ListingCase) => ({
  store: listing.store,
  country: listing.country,
  defaultLocalization: null,
});

export const caseLocalization = (listing: ListingCase): AppStoreLocalization =>
  defaultLocalizationIn(judgedApp(listing), listing.country);

const textsOf = (listing: ListingCase): ListingTexts => ({
  id: 'snapshot',
  title: listing.title,
  subtitle: listing.subtitle ?? null,
  summary: listing.shortDescription ?? listing.subtitle ?? null,
  description: listing.description ?? '',
  price: listing.price ?? null,
});

const localizedOf = ({
  localization,
  title,
  subtitle,
}: CaseLocalization): LocalizedTexts => ({
  localization,
  texts: {
    id: `snapshot-${localization}`,
    title,
    subtitle,
    summary: subtitle,
    description: '',
  },
});

const sourcesOf = (listing: ListingCase): CoverageSources => ({
  listings: new Map(
    [listing.country, listing.market?.country]
      .filter((country): country is string => country !== undefined)
      .map((country) => [country, textsOf(listing)]),
  ),
  localized: new Map(
    listing.localized
      ? [[listing.country, [localizedOf(listing.localized)]]]
      : [],
  ),
  keywordFields: fieldPhrases(
    listing.store === Store.APP_STORE && listing.keywordField
      ? [
          {
            localization: caseLocalization(listing),
            phrases: parseKeywordField(listing.keywordField).phrases,
          },
        ]
      : [],
  ),
  importedFields: new Set(),
});

export function derivedClassOf(
  listing: ListingCase,
  text: string,
): KeywordClass | undefined {
  const keyword = listing.keywords.find((candidate) => candidate.text === text);
  if (!keyword?.search || keyword.keywordClass) return keyword?.keywordClass;
  const profile = profileForListing(
    brandProfileOf({
      title: listing.appName,
      developer: listing.developer ?? null,
      storeAppId: CASE_STORE_APP_ID,
      competitorTitles: listing.competitorNames ?? [],
    }),
    { words: contentWords(relevanceText(textsOf(listing))), titles: [] },
  );
  return classifyKeyword(
    {
      text,
      flags: [],
      serpRelevance: keyword.search.relevance ?? null,
      leaders: keyword.search.leaders,
    },
    profile,
  );
}

const caseTracked = (
  keyword: CaseKeyword,
  keywordId: string,
  country: string,
  keywordClass: KeywordClass | undefined,
): TrackedKeywordItem =>
  trackedKeyword({
    keywordId,
    text: keyword.text,
    country,
    opportunity: keyword.opportunity ?? 60,
    volume: keyword.volume ?? 40,
    relevance: keyword.relevance ?? 80,
    latestPosition: keyword.position ?? null,
    ...(keywordClass ? { keywordClass } : {}),
    ...(keyword.possibleBrand ? { possibleBrand: true } : {}),
  });

const trackedOf = (
  listing: ListingCase,
  keyword: CaseKeyword,
): TrackedKeywordItem =>
  caseTracked(
    keyword,
    caseKeywordId(keyword.text),
    listing.country,
    derivedClassOf(listing, keyword.text),
  );

const rankingDays = (keyword: CaseKeyword, now: Date): ActionRankingDay[] =>
  Array.from({ length: keyword.daysInBand ?? 7 }, (_, index) => ({
    date: new Date(now.getTime() - index * DAY_MS).toISOString().slice(0, 10),
    position: keyword.position ?? null,
  })).reverse();

const marketTracked = ({ market }: ListingCase): TrackedKeywordItem[] =>
  market
    ? market.keywords.map((keyword) =>
        caseTracked(
          keyword,
          marketKeywordId(market.country, keyword.text),
          market.country,
          keyword.keywordClass,
        ),
      )
    : [];

const marketOf = (
  listing: ListingCase,
  sources: CoverageSources,
  tracked: TrackedKeywordItem[],
  {
    country = listing.country,
    live,
  }: { country?: string; live?: CoverageSources } = {},
): ActionMarketMetadata => {
  const inputs: ListingAuditInputs = {
    app: judgedApp(listing),
    appName: listing.appName,
    market: country,
    localization: null,
    active: tracked.filter((keyword) => keyword.country === country),
    competitorNames: listing.competitorNames ?? [],
    ownNames: listing.ownNames ?? [],
    adFree: listing.adFree ?? false,
    sources,
    view: sources.listings.get(country),
    editedFields: live
      ? editedFields(live.listings.get(country), sources.listings.get(country))
      : new Set(),
  };
  const built = buildListingAudit(inputs);
  return {
    country,
    coverage: actionCoverageOf(built),
    fields: built.fields,
    placements: marketPlacements(inputs, built, tracked, listing.provenName),
    subtitleUnread: false,
  };
};

const rankedDays = (
  keywords: CaseKeyword[],
  idOf: (text: string) => string,
  now: Date,
): [string, ActionRankingDay[]][] =>
  keywords
    .filter((keyword) => keyword.position !== undefined)
    .map((keyword) => [idOf(keyword.text), rankingDays(keyword, now)]);

export function contextOf(listing: ListingCase, now: Date): ActionContext {
  const active = listing.keywords.map((keyword) => trackedOf(listing, keyword));
  const elsewhere = marketTracked(listing);
  const sources = sourcesOf(listing);
  const tracked = [...active, ...elsewhere];
  const market = marketOf(listing, sources, tracked);
  const volatile = new Set(listing.volatileKeywords ?? []);
  const moved = (listing.moved ?? []).map((text) =>
    keywordActionFingerprint('keyword.add_uncovered', {
      appId: CASE_APP_ID,
      store: listing.store,
      country: listing.country,
      keywordId: caseKeywordId(text),
    }),
  );
  return actionContext([
    contextApp({
      id: CASE_APP_ID,
      storeAppId: CASE_STORE_APP_ID,
      name: listing.appName,
      store: listing.store,
      country: listing.country,
      trackedKeywords: tracked,
      keywordsByCountry: new Map([
        [listing.country, active],
        ...(listing.market
          ? [[listing.market.country, elsewhere] as const]
          : []),
      ]),
      coverage: market.coverage,
      metadataFields: market.fields,
      placements: market.placements,
      marketMetadata: listing.market
        ? [
            marketOf(listing, sources, tracked, {
              country: listing.market.country,
            }),
          ]
        : [],
      rankingDaysByKeyword: new Map([
        ...rankedDays(listing.keywords, caseKeywordId, now),
        ...rankedDays(
          listing.market?.keywords ?? [],
          (text) => marketKeywordId(listing.market?.country ?? '', text),
          now,
        ),
      ]),
      movedKeywordFingerprints: new Set(moved),
      volatilityByKeyword: new Map(
        listing.keywords.map((keyword) => [
          caseKeywordId(keyword.text),
          volatile.has(keyword.text) ? VOLATILITY_THRESHOLD + 10 : 0,
        ]),
      ),
    }),
  ]);
}

export function draftTarget(listing: ListingCase) {
  return listing.store === Store.APP_STORE
    ? {
        store: Store.APP_STORE,
        localization: caseLocalization(listing),
      }
    : { store: Store.GOOGLE_PLAY, country: listing.country };
}

export function draftedContextOf(
  context: ActionContext,
  listing: ListingCase,
  draft: ListingDraftTexts,
): ActionContext {
  const app = context.apps.find((entry) => entry.id === CASE_APP_ID)!;
  const live = sourcesOf(listing);
  const sources = withDraft(
    live,
    judgedApp(listing),
    draftTarget(listing),
    draft,
  );
  const home = withDraftedMarket(
    context,
    CASE_APP_ID,
    marketOf(listing, sources, app.trackedKeywords, { live }),
  );
  const { market } = listing;
  return market
    ? withDraftedMarket(
        home,
        CASE_APP_ID,
        marketOf(listing, sources, app.trackedKeywords, {
          country: market.country,
          live,
        }),
      )
    : home;
}

export const appliedListing = (
  listing: ListingCase,
  draft: ListingDraftTexts,
): ListingCase => ({
  ...listing,
  title: draft.title ?? listing.title,
  subtitle: draft.subtitle ?? listing.subtitle,
  shortDescription: draft.shortDescription ?? listing.shortDescription,
  description: draft.description ?? listing.description,
  keywordField: draft.keywordField ?? listing.keywordField,
});
