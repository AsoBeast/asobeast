import {
  defaultLocalizationIn,
  type MetadataField,
  type MetadataFieldAudit,
} from '@asobeast/shared';
import type { ActionContextApp } from '../action-context';
import { appListings } from '../action-market-metadata';
import { budgetOf, type MarketPlan } from '../placement-plan';

export type PlanGroupApp = Pick<
  ActionContextApp,
  | 'store'
  | 'country'
  | 'defaultLocalization'
  | 'recordedLocalizations'
  | 'coverage'
  | 'metadataFields'
  | 'placements'
  | 'subtitleUnread'
  | 'marketMetadata'
>;

export interface MarketGrouping {
  groupOf: (country: string) => string;
  home: string;
}

const SHOWN_FIELDS: readonly MetadataField[] = [
  'title',
  'subtitle',
  'description',
];

const shownValue = (
  fields: readonly MetadataFieldAudit[],
  field: MetadataField,
): string | null =>
  fields.find((entry) => entry.field === field)?.value ?? null;

const showsHomeText = (
  home: readonly MetadataFieldAudit[],
  market: readonly MetadataFieldAudit[],
): boolean =>
  shownValue(home, 'title') !== null &&
  SHOWN_FIELDS.every(
    (field) => shownValue(home, field) === shownValue(market, field),
  );

export function planGroupOf(app: PlanGroupApp, country: string): string {
  if (app.store === 'GOOGLE_PLAY') return country;
  const home = defaultLocalizationIn(app, app.country);
  if (country === app.country) return home;
  const own = defaultLocalizationIn(app, country);
  const market = app.marketMetadata.find((entry) => entry.country === country);
  return !app.recordedLocalizations.has(own) &&
    market &&
    showsHomeText(app.metadataFields, market.fields)
    ? home
    : own;
}

export function groupStart(
  markets: readonly (readonly MetadataFieldAudit[])[],
): MarketPlan {
  const chars = new Map<MetadataField, number>();
  for (const [field, free] of markets.flatMap((fields) => [
    ...budgetOf(fields),
  ])) {
    chars.set(field, Math.min(free, chars.get(field) ?? free));
  }
  return { chars, words: new Map() };
}

export const groupStartOf = (app: PlanGroupApp, group: string): MarketPlan =>
  groupStart(
    appListings(app)
      .filter((market) => planGroupOf(app, market.country) === group)
      .map((market) => market.fields),
  );

export const planGrouping = (app: PlanGroupApp): MarketGrouping => ({
  groupOf: (country) => planGroupOf(app, country),
  home: app.country,
});
