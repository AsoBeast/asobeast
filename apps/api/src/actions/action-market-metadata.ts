import {
  MetadataFieldAudit,
  TrackedKeywordItem,
  UnknownStorefrontError,
} from '@asobeast/shared';
import type { ActionCoverageRow } from '../metadata/listing-audit-builder';
import { MissingListingError } from '../apps/missing-listing';
import { KeywordPlacements } from '../metadata/keyword-placements';
import type { ActionsMetadataAudit } from '../metadata/metadata.service';

export interface ActionMarketMetadata {
  country: string;
  coverage: ActionCoverageRow[];
  fields: MetadataFieldAudit[];
  placements: KeywordPlacements;
  subtitleUnread: boolean;
}

export interface ActionListings {
  country: string;
  coverage: ActionCoverageRow[];
  metadataFields: MetadataFieldAudit[];
  placements: KeywordPlacements;
  subtitleUnread: boolean;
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
      placements: app.placements,
      subtitleUnread: app.subtitleUnread,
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
  audit: (country: string) => Promise<ActionsMetadataAudit>,
  onSkip: (country: string, error: unknown) => void,
): Promise<ActionMarketMetadata[]> {
  const markets: ActionMarketMetadata[] = [];
  for (const country of countries) {
    try {
      const { coverage, fields, placements, subtitleUnread } =
        await audit(country);
      markets.push({ country, coverage, fields, placements, subtitleUnread });
    } catch (error) {
      if (!isUnreadableMarket(error)) throw error;
      onSkip(country, error);
    }
  }
  return markets;
}
