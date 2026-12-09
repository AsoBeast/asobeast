import {
  formatUtcDate,
  formatUtcDateRange,
  type RatingDroppedPayload,
  type ReleaseDay,
} from '@asobeast/shared';
import type { ReportFact, ReportRow } from './report';
import { listPhrase, plural } from './report-rows';

type MarketLabel = (country: string) => string;

const DAY_MS = 86_400_000;

const average = (value: number): string => value.toFixed(2);

const count = (value: number): string => value.toLocaleString('en-US');

const versionLabel = (version: string): string =>
  `v${version.replace(/^v/i, '')}`;

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

const releaseLabel = (release: ReleaseDay): string =>
  `${versionLabel(release.version)} on ${formatUtcDate(release.releasedOn)}`;

function shippedClause(alert: RatingDroppedPayload): string {
  if (!alert.release) return '';
  return `, since ${versionLabel(alert.release.version)} shipped on ${formatUtcDate(alert.release.releasedOn)}`;
}

function alsoFellClause(
  alert: RatingDroppedPayload,
  marketLabel: MarketLabel,
): string {
  if (!alert.markets?.length) return '';
  const markets = alert.markets.map((market) => marketLabel(market.country));
  return `, and also fell in ${listPhrase(markets)}`;
}

export function ratingDropSentence(
  alert: RatingDroppedPayload,
  app: string,
  market: string,
  marketLabel: MarketLabel,
): string {
  const days = plural(daysBetween(alert.fromDate, alert.toDate), 'day');
  return `${app}'s average rating fell from ${average(alert.from)} to ${average(alert.to)} in ${market} over ${days}${shippedClause(alert)}${alsoFellClause(alert, marketLabel)}`;
}

export function ratingDropFacts(
  alert: RatingDroppedPayload,
  market: string,
  marketLabel: MarketLabel,
): ReportFact[] {
  return [
    { label: 'Market', value: market },
    {
      label: 'Rating',
      value: `${average(alert.from)} → ${average(alert.to)}`,
    },
    { label: 'Drop', value: plural(alert.dropTenths, 'tenth') },
    {
      label: 'Ratings',
      value: `${count(alert.fromCount)} → ${count(alert.toCount)}`,
    },
    {
      label: 'Period',
      value: formatUtcDateRange(alert.fromDate, alert.toDate),
    },
    ...(alert.version
      ? [{ label: 'Version', value: versionLabel(alert.version) }]
      : []),
    ...(alert.release
      ? [{ label: 'After release', value: releaseLabel(alert.release) }]
      : []),
    ...(alert.markets?.length
      ? [
          {
            label: 'Also fell in',
            value: listPhrase(
              alert.markets.map(
                (fallen) =>
                  `${marketLabel(fallen.country)} ${average(fallen.from)} → ${average(fallen.to)}`,
              ),
            ),
          },
        ]
      : []),
  ];
}

export function ratingDropRow(alert: RatingDroppedPayload): ReportRow {
  const drop = `down ${plural(alert.dropTenths, 'tenth')}`;
  return {
    kind: 'move',
    label: 'Average rating',
    from: average(alert.from),
    to: average(alert.to),
    note: alert.release
      ? `${drop} · ${versionLabel(alert.release.version)}`
      : drop,
  };
}
