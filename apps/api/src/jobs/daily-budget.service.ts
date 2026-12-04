import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  BudgetCompletion,
  BudgetQuota,
  DailyBudget,
  DISCOVERY_CHECKS_PER_RUN,
  DiscoveryBudget,
  Store,
  STORES,
  StoreDailyBudget,
} from '@asobeast/shared';
import { QuotaService } from '../auth/quota.service';
import { Env } from '../config/env';
import { DailyCapacity } from './daily-capacity.service';
import { completionHours, nextDailyRun } from './daily-schedule';
import { DailyCategoryBuckets } from './daily-category-buckets.service';
import { DailyTargets, DailyTargetsCollector } from './daily-targets.service';
import { localizationReads } from './localization-reads';
import { OverLimitRegistry } from './over-limit.registry';
import { requestsFor, requestsPerJob } from './request-weights';
import { reviewLanguagesOf } from '../reviews/review-languages';

const HOUR_MS = 3_600_000;

@Injectable()
export class DailyBudgetService {
  constructor(
    private readonly targets: DailyTargetsCollector,
    private readonly categoryBuckets: DailyCategoryBuckets,
    private readonly capacity: DailyCapacity,
    private readonly quota: QuotaService,
    private readonly overLimit: OverLimitRegistry,
    private readonly config: ConfigService<Env, true>,
  ) {}

  async estimate(): Promise<DailyBudget> {
    const [targets, shipped, discoveryApps] = await Promise.all([
      this.targets.collect(),
      this.targets.shipped(),
      this.targets.discoveryApps(),
    ]);
    const buckets = await this.categoryBuckets.of(
      targets.apps.map((app) => app.id),
    );

    const stores = await Promise.all(
      STORES.map(async (store) => ({
        ...(await this.storeBudget(store, { ...targets, shipped }, buckets)),
        discovery: this.discoveryBudget(store, discoveryApps),
      })),
    );
    const total = sum(stores, (store) => store.total);
    const capacityPerDay = sum(stores, (store) => store.capacityPerDay);

    return {
      apps: sum(stores, (store) => store.apps),
      keywords: sum(stores, (store) => store.keywords),
      categories: sum(stores, (store) => store.categories),
      reviews: sum(stores, (store) => store.reviews),
      total,
      capacityPerDay,
      utilization: Math.max(...stores.map((store) => store.utilization)),
      stores,
      quota: await this.budgetQuota(),
      completion: this.projectCompletion(stores),
      marketListings: sum(stores, (store) => store.marketListings ?? 0),
      localizations: sum(stores, (store) => store.localizations ?? 0),
      discovery: {
        checksPerWeek: sum(stores, (store) => store.discovery.checksPerWeek),
        requestsPerWeek: sum(
          stores,
          (store) => store.discovery.requestsPerWeek,
        ),
      },
    };
  }

  private discoveryBudget(
    store: Store,
    apps: readonly { store: Store }[],
  ): DiscoveryBudget {
    const scheduled = Boolean(
      this.config.get('CRON_DISCOVERY', { infer: true }),
    );
    const checksPerWeek = scheduled
      ? apps.filter((app) => app.store === store).length *
        DISCOVERY_CHECKS_PER_RUN[store]
      : 0;
    return {
      checksPerWeek,
      requestsPerWeek: checksPerWeek * requestsPerJob(store, 'keywords'),
    };
  }

  private async storeBudget(
    store: Store,
    targets: DailyTargets & { shipped: ReadonlyMap<string, string[]> },
    buckets: { store: Store }[],
  ): Promise<StoreDailyBudget> {
    const marketListings = targets.marketListings.filter(
      (listing) => listing.store === store,
    ).length;
    const listings = [
      ...targets.apps.filter((app) => app.store === store),
      ...targets.marketListings.filter((listing) => listing.store === store),
    ];
    const localizations = localizationReads(listings, targets.shipped);
    const apps = listings.length + localizations;
    const keywords = targets.keywords.filter(
      (keyword) => keyword.store === store,
    ).length;
    const categories = buckets.filter(
      (bucket) => bucket.store === store,
    ).length;
    const reviewApps = targets.reviewApps.filter((app) => app.store === store);
    const reviews = reviewApps.length;
    const reviewRequests = sum(reviewApps, (app) =>
      Math.max(reviewLanguagesOf(app.store, app.country).length, 1),
    );
    const total = requestsFor(store, {
      apps,
      keywords,
      categories,
      reviews: reviewRequests,
    });
    const capacityPerDay = await this.capacity.perDay(store);

    return {
      store,
      apps,
      keywords,
      categories,
      reviews,
      total,
      capacityPerDay,
      utilization:
        capacityPerDay > 0
          ? Math.round((total / capacityPerDay) * 1000) / 1000
          : 0,
      marketListings,
      localizations,
    };
  }

  private async budgetQuota(): Promise<BudgetQuota | null> {
    if (!this.quota.enforced) return null;
    const [usage, state] = await Promise.all([
      this.quota.usage(),
      this.overLimit.state(),
    ]);
    return {
      plan: usage.plan,
      apps: { used: usage.apps, limit: usage.limits.apps },
      keywordMarkets: {
        used: usage.keywordMarkets,
        limit: usage.limits.keywordMarkets,
      },
      overLimitSince: state.since?.toISOString() ?? null,
    };
  }

  private projectCompletion(stores: StoreDailyBudget[]): BudgetCompletion {
    const perStore = stores.map((store) =>
      completionHours(store.total, store.capacityPerDay),
    );
    const hours = perStore.every((store) => store !== null)
      ? Math.max(...perStore)
      : null;
    const startsAt = nextDailyRun(
      this.config.get('CRON_DAILY', { infer: true }),
      new Date(),
    );
    return {
      startsAt: startsAt?.toISOString() ?? null,
      completesAt:
        startsAt && hours !== null
          ? new Date(startsAt.getTime() + hours * HOUR_MS).toISOString()
          : null,
      hours,
    };
  }
}

function sum<T>(items: T[], select: (item: T) => number): number {
  return items.reduce((acc, item) => acc + select(item), 0);
}
