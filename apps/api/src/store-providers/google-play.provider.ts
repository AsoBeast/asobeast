import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  CategoryCollection,
  CHART_DEPTH,
  MarketAvailability,
  MarketAvailabilityResult,
  OVERALL_GENRE,
} from '@asobeast/shared';
import { Prisma, Store } from '@prisma/client';
import { MissingApp, StoreAppNotFoundError, StoreRequestError } from './errors';
import { Abortable, storeDeadline } from './store-deadline';
import { reviewPagesWithin } from './review-pages';
import { googlePlayLanguage } from './google-play-language';
import { googlePlayReviewLanguages } from './play-review-languages';
import { retryStoreCall } from './store-retry';
import {
  isMissingApp,
  GOOGLE_PLAY_LIB,
  GPLAY_COLLECTIONS,
  GooglePlayCountryAvailability,
  GooglePlayLib,
  GooglePlayReviewResult,
  GooglePlaySearchResult,
} from './google-play.lib';
import {
  ChartItem,
  NormalizedApp,
  ReviewResult,
  SearchItem,
  StoreProvider,
  SuggestItem,
} from './types';
import { toChartItem } from './chart-item';
import { playReleaseDate } from './google-play-release-date';

const SEARCH_MAX = 250;
const REVIEWS_PER_PAGE = 50;
const DEVELOPER_APPS_MAX = 30;
const VERSION_VARIES_WITH_DEVICE = 'VARY';

const toMarketAvailability = (
  status: GooglePlayCountryAvailability['status'] | undefined,
): MarketAvailability =>
  status === 'available' || status === 'unavailable' ? status : 'unknown';

const COLLECTION_CONSTANTS: Record<CategoryCollection, string> = {
  free: GPLAY_COLLECTIONS.TOP_FREE,
  paid: GPLAY_COLLECTIONS.TOP_PAID,
  grossing: GPLAY_COLLECTIONS.GROSSING,
};

const replyDate = (value: string | null | undefined): Date | undefined => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : undefined;
};

const toReviewResult = (review: GooglePlayReviewResult): ReviewResult => ({
  reviewId: review.id,
  userName: review.userName,
  score: review.score,
  title: review.title ?? undefined,
  text: review.text ?? '',
  version: review.version ?? undefined,
  updatedAt: new Date(review.date),
  repliedAt: replyDate(review.replyDate),
  replyText: review.replyText ?? undefined,
});

@Injectable()
export class GooglePlayProvider implements StoreProvider {
  readonly store = Store.GOOGLE_PLAY;
  private readonly logger = new Logger(GooglePlayProvider.name);

  constructor(@Inject(GOOGLE_PLAY_LIB) private readonly lib: GooglePlayLib) {}

  async getApp(storeAppId: string, country: string): Promise<NormalizedApp> {
    const lang = googlePlayLanguage(country);
    const raw = await this.call(
      'getApp',
      (deadline) =>
        this.lib.app({ appId: storeAppId, country, lang, ...deadline }),
      { storeAppId, country },
    );
    return {
      store: this.store,
      storeAppId: raw.appId,
      title: raw.title,
      summary: raw.summary,
      description: raw.description,
      iconUrl: raw.icon,
      ratingAvg: raw.score,
      ratingCount: raw.ratings,
      installs:
        raw.minInstalls === undefined ? undefined : BigInt(raw.minInstalls),
      price: raw.price,
      version:
        raw.version === VERSION_VARIES_WITH_DEVICE ? undefined : raw.version,
      releasedAt: playReleaseDate(raw.released, lang),
      storeUpdatedAt: new Date(raw.updated),
      raw: raw as unknown as Prisma.InputJsonValue,
      searchable: true,
    };
  }

  async search(
    term: string,
    country: string,
    num: number,
  ): Promise<SearchItem[]> {
    const lang = googlePlayLanguage(country);
    const results = await this.call('search', (deadline) =>
      this.lib.search({
        term,
        country,
        lang,
        num: Math.min(num, SEARCH_MAX),
        ...deadline,
      }),
    );
    return results.map((item) => this.toSearchItem(item));
  }

  async suggest(term: string, country: string): Promise<SuggestItem[]> {
    const lang = googlePlayLanguage(country);
    const results = await this.call('suggest', (deadline) =>
      this.lib.suggest({ term, country, lang, ...deadline }),
    );
    return results.map((suggestion) => ({ term: suggestion }));
  }

  async similar(storeAppId: string, country: string): Promise<SearchItem[]> {
    const lang = googlePlayLanguage(country);
    const results = await this.call('similar', (deadline) =>
      this.lib.similar({ appId: storeAppId, country, lang, ...deadline }),
    );
    return results.map((item) => this.toSearchItem(item));
  }

  async topCharts(
    collection: CategoryCollection,
    genre: string,
    num: number,
    country: string,
  ): Promise<ChartItem[]> {
    const lang = googlePlayLanguage(country);
    const category = genre === OVERALL_GENRE ? 'APPLICATION' : genre;
    const results = await this.call('topCharts', (deadline) =>
      this.lib.list({
        collection: COLLECTION_CONSTANTS[collection],
        category,
        num: Math.min(num, CHART_DEPTH.GOOGLE_PLAY),
        country,
        lang,
        ...deadline,
      }),
    );
    return results.map((item) =>
      toChartItem({
        storeAppId: item.appId,
        title: item.title,
        developer: item.developer,
        iconUrl: item.icon,
        free: item.free,
      }),
    );
  }

  async reviews(
    storeAppId: string,
    country: string,
    pages: number,
    languages: readonly string[] = googlePlayReviewLanguages(country),
  ): Promise<ReviewResult[]> {
    const lastPage = reviewPagesWithin(pages);
    const reviews = new Map<string, ReviewResult>();
    for (const lang of languages) {
      const rows = await this.reviewPages(storeAppId, country, lang, lastPage);
      for (const row of rows) {
        if (!reviews.has(row.id)) {
          reviews.set(row.id, toReviewResult(row));
        }
      }
    }
    return [...reviews.values()];
  }

  private async reviewPages(
    storeAppId: string,
    country: string,
    lang: string,
    pages: number,
  ): Promise<GooglePlayReviewResult[]> {
    const rows: GooglePlayReviewResult[] = [];
    let token: string | undefined;
    for (let page = 1; page <= pages; page++) {
      const current = await this.call('reviews', (deadline) =>
        this.lib.reviews({
          appId: storeAppId,
          country,
          lang,
          num: REVIEWS_PER_PAGE,
          paginate: true,
          nextPaginationToken: token,
          ...deadline,
        }),
      );
      rows.push(...current.data);
      if (current.nextPaginationToken === null) {
        break;
      }
      token = current.nextPaginationToken;
    }
    return rows;
  }

  async availability(
    storeAppId: string,
    countries: string[],
  ): Promise<MarketAvailabilityResult[]> {
    const lang = googlePlayLanguage(countries[0] ?? 'us');
    try {
      const result = await this.lib.availability({
        appId: storeAppId,
        countries,
        lang,
        ...storeDeadline(),
      });
      return countries.map((country) => ({
        country,
        status: toMarketAvailability(result.countries[country]?.status),
      }));
    } catch (error) {
      this.logger.warn(
        `availability probe failed for ${storeAppId}: ${messageOf(error)}`,
      );
      return countries.map((country) => ({
        country,
        status: 'unknown' as const,
      }));
    }
  }

  async developerApps(devId: string, country: string): Promise<SearchItem[]> {
    const lang = googlePlayLanguage(country);
    const results = await this.call('developerApps', (deadline) =>
      this.lib.developer({
        devId,
        country,
        lang,
        num: DEVELOPER_APPS_MAX,
        ...deadline,
      }),
    );
    return results.map((item) => this.toSearchItem(item));
  }

  private toSearchItem(item: GooglePlaySearchResult): SearchItem {
    return {
      storeAppId: item.appId,
      title: item.title,
      developer: item.developer,
      ...(item.summary ? { listingText: item.summary } : {}),
      ...(item.icon ? { iconUrl: item.icon } : {}),
      ratingAvg: item.score,
    };
  }

  private async call<T>(
    method: string,
    fn: (deadline: Abortable) => Promise<T>,
    missing?: MissingApp,
  ): Promise<T> {
    try {
      return await retryStoreCall(
        fn,
        (error) => missing !== undefined && isMissingApp(error),
      );
    } catch (error) {
      if (missing !== undefined && isMissingApp(error)) {
        throw new StoreAppNotFoundError(
          this.store,
          missing.storeAppId,
          missing.country,
        );
      }
      throw new StoreRequestError(this.store, method, messageOf(error), {
        cause: error,
      });
    }
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error
    ? `${error.name}: ${error.message}`
    : String(error);
}
