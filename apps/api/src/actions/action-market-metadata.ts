import {
  KeywordCoverageRow,
  MetadataAuditResult,
  MetadataFieldAudit,
  TrackedKeywordItem,
  UnknownStorefrontError,
} from '@asobeast/shared';
import { MissingListingError } from '../apps/missing-listing';

export interface ActionMarketMetadata {
  country: string;
  coverage: KeywordCoverageRow[];
  fields: MetadataFieldAudit[];
}

export interface ActionListings {
  country: string;
  coverage: KeywordCoverageRow[];
  metadataFields: MetadataFieldAudit[];
  marketMetadata: ActionMarketMetadata[];
}

export function metadataMarkets(
  home: string,
  tracked: readonly TrackedKeywordItem[],
): string[] {
  return [
    ...new Set(
      tracked
        .filter((item) => item.active && item.country !== home)
        .map((item) => item.country),
    ),
  ].sort();
}

export function appListings(app: ActionListings): ActionMarketMetadata[] {
  return [
    {
      country: app.country,
      coverage: app.coverage,
      fields: app.metadataFields,
    },
    ...app.marketMetadata,
  ];
}

function isUnreadableMarket(error: unknown): boolean {
  return (
    error instanceof MissingListingError ||
    error instanceof UnknownStorefrontError
  );
}

export async function auditMarkets(
  countries: readonly string[],
  audit: (country: string) => Promise<MetadataAuditResult>,
  onSkip: (country: string, error: unknown) => void,
): Promise<ActionMarketMetadata[]> {
  const markets: ActionMarketMetadata[] = [];
  for (const country of countries) {
    try {
      const { coverage, fields } = await audit(country);
      markets.push({ country, coverage, fields });
    } catch (error) {
      if (!isUnreadableMarket(error)) throw error;
      onSkip(country, error);
    }
  }
  return markets;
}
