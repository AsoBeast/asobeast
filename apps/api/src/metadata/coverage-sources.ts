import { Store } from '@prisma/client';
import { AppStoreLocalization } from '@asobeast/shared';
import {
  latestListingTexts,
  latestLocalizedTexts,
  ListingTexts,
  LocalizedTexts,
} from '../apps/listing-texts';
import { storedLocalization } from '../apps/listing';
import { storedKeywordFields } from '../keywords/keyword-field-index';
import {
  fieldSyncOf,
  StoredFieldSync,
} from '../keywords/keyword-field-managed';
import { PrismaService } from '../prisma/prisma.service';
import { CoverageSources } from './keyword-coverage-judge';
import { fieldPhrases } from './listing-surfaces';

export interface CoverageApp {
  id: string;
  store: Store;
  country: string;
  defaultLocalization: string | null;
}

export interface ListingView {
  market: string;
  localization: AppStoreLocalization | null;
}

export interface LoadedCoverage {
  sources: CoverageSources;
  view: ListingTexts | undefined;
}

const isJsonObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const importedFieldsOf = (
  sync: StoredFieldSync | null,
): ReadonlySet<string> =>
  sync?.syncedAt &&
  sync.lastError === null &&
  isJsonObject(sync.descriptionFingerprints)
    ? new Set(Object.keys(sync.descriptionFingerprints))
    : new Set();

export async function loadCoverageSources(
  prisma: PrismaService,
  app: CoverageApp,
  countries: readonly string[],
  view: ListingView,
): Promise<LoadedCoverage> {
  const [listings, stored, sync] = await Promise.all([
    latestListingTexts(prisma, app.id, app.country, [
      app.country,
      view.market,
      ...countries,
    ]),
    storedKeywordFields(prisma, app.id),
    fieldSyncOf(prisma, app.id),
  ]);
  const localized =
    app.store === Store.APP_STORE
      ? await latestLocalizedTexts(prisma, app, [...listings.keys()])
      : new Map<string, LocalizedTexts[]>();
  const localization = storedLocalization(app, view.market, view.localization);
  return {
    sources: {
      listings,
      localized,
      keywordFields: fieldPhrases(stored),
      importedFields: importedFieldsOf(sync),
    },
    view:
      localization === null
        ? listings.get(view.market)
        : localized
            .get(view.market)
            ?.find((entry) => entry.localization === localization)?.texts,
  };
}
