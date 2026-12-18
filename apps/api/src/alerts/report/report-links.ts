import {
  chartColumnsPath,
  chartTablePath,
  FUNNEL_SPIKE_EVENTS,
  type ChartMoveScope,
} from '@asobeast/shared';
import { appLink, webLink } from '../../mail/email-links';
import type { OwnedGroupKind, ReportLink } from './report';

export type AppPageGroupKind = Exclude<
  OwnedGroupKind,
  'chartMoves' | 'availability' | 'funnelSpikes'
>;

export interface ReportLinks {
  home: ReportLink | null;
  app: (appId: string) => ReportLink | null;
  group: (
    appId: string,
    kind: AppPageGroupKind,
    total: number,
    scores?: readonly number[],
  ) => ReportLink | null;
  funnelSpikes: (appId: string, total: number) => ReportLink | null;
  charts: (chart: ChartMoveScope | null, total: number) => ReportLink | null;
  chart: (chart: ChartMoveScope, date: string) => ReportLink | null;
  competitors: (appId: string, total: number) => ReportLink | null;
  action: (href: string | null) => ReportLink | null;
  reviews: (appId: string, score: number) => ReportLink | null;
  ratingDrop: (appId: string, actionId: string | null) => ReportLink | null;
  appReviews: (appId: string) => ReportLink | null;
  ratings: (appId: string) => ReportLink | null;
}

const GROUP_PATHS: Record<AppPageGroupKind, string> = {
  rankDrops: '/keywords',
  rankImprovements: '/keywords',
  milestones: '/keywords',
  firstRankings: '/keywords',
  overtakes: '/keywords',
  serpEntrants: '/rankings',
  changes: '/changes',
  ratingDrops: '/reviews',
  negativeReviews: '/reviews',
  newReviews: '/reviews',
  reviewSpikes: '/reviews',
  actions: '/actions',
};

function singleScore(scores: readonly number[] | undefined): number | null {
  const unique = new Set(scores);
  return unique.size === 1 ? [...unique][0] : null;
}

function groupQuery(
  kind: AppPageGroupKind,
  scores: readonly number[] | undefined,
): string {
  const score = singleScore(scores);
  if (kind === 'negativeReviews') {
    return score === null ? '?sort=lowest' : `?score=${score}`;
  }
  if (kind === 'newReviews' && score !== null) return `?score=${score}`;
  return '';
}

const labelled = (href: string | null, label: string): ReportLink | null =>
  href ? { href, label } : null;

export function reportLinks(origin: string | null): ReportLinks {
  const page = (path: string, label: string) =>
    labelled(webLink(origin, path), label);
  return {
    home: page('/', 'Open AsoBeast'),
    app: (appId) => labelled(appLink(origin, appId), 'Open app'),
    group: (appId, kind, total, scores) =>
      page(
        `/apps/${appId}${GROUP_PATHS[kind]}${groupQuery(kind, scores)}`,
        `See all ${total} in AsoBeast`,
      ),
    funnelSpikes: (appId, total) =>
      page(
        `/alerts?app=${appId}&type=${FUNNEL_SPIKE_EVENTS.join(',')}`,
        `See all ${total} in AsoBeast`,
      ),
    charts: (chart, total) =>
      chart
        ? page(chartColumnsPath(chart), `See all ${total} in AsoBeast`)
        : null,
    chart: (chart, date) =>
      page(chartTablePath(chart, { date }), 'Open the chart'),
    competitors: (appId, total) =>
      page(`/apps/${appId}/competitors`, `See all ${total} competitors`),
    action: (href) => labelled(href, 'Open the action'),
    reviews: (appId, score) =>
      page(
        `/apps/${appId}${GROUP_PATHS.newReviews}${groupQuery('newReviews', [score])}`,
        'Open reviews',
      ),
    ratingDrop: (appId, actionId) =>
      actionId
        ? page(
            `/actions?action=${encodeURIComponent(actionId)}`,
            'Open the action',
          )
        : page(`/apps/${appId}${GROUP_PATHS.ratingDrops}`, 'Open reviews'),
    appReviews: (appId) =>
      page(`/apps/${appId}${GROUP_PATHS.reviewSpikes}`, 'Open reviews'),
    ratings: (appId) => page(`/apps/${appId}?visView=rating`, 'Open ratings'),
  };
}
