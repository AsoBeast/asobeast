import {
  formatUtcDateRange,
  type AlertBatchAppSection,
  type AlertBatchPayload,
  type FunnelSpikePayload,
} from '@asobeast/shared';
import {
  isRankMoveGroup,
  MOVES_PER_APP,
  OWNED_GROUP_KINDS,
  type AlertReport,
  type GroupTone,
  type OwnedGroupKind,
  type ReportApp,
  type ReportGroup,
  type ReportIdentity,
  type ReportLink,
  type ReportRow,
  type ReportTone,
} from './report';
import {
  chartMoveRows,
  chartMoveTone,
  mergeChartMoves,
} from './report-chart-moves';
import { reportLinks, type ReportLinks } from './report-links';
import { availabilityRow } from './report-availability';
import { funnelSpikeDetail } from './report-funnel-spike';
import { ratingDropRow } from './report-rating-drop';
import { ratingJumpRow } from './report-rating-jump';
import { reviewSpikeRow, reviewSpikeTone } from './report-review-spike';
import {
  actionRow,
  changeRows,
  entrantRows,
  firstRankingRow,
  milestoneRow,
  overtakeRow,
  rankRow,
  reviewRow,
  reviewsTone,
} from './report-rows';
import { appName, plural, sentenceOf } from './report-sentences';

export interface ReportCaps {
  apps: number;
  competitors: number;
  rows: number;
}

export const DEFAULT_CAPS: ReportCaps = { apps: 10, competitors: 10, rows: 20 };

type Section = AlertBatchAppSection;
type CompetitorSection = Section['competitors'][number];

interface GroupSource {
  title: string;
  tone: (section: Section) => GroupTone;
  rows: (section: Section, country: string) => ReportRow[];
}

const always = (tone: GroupTone) => (): GroupTone => tone;

const newReviewsOf = (section: Section) => section.newReviews ?? [];

const reviewSpikesOf = (section: Section) => section.reviewSpikes ?? [];

const funnelSpikeRow = (alert: FunnelSpikePayload): ReportRow => ({
  kind: 'text',
  text: sentenceOf(alert, false).text,
  detail: funnelSpikeDetail(alert),
});

const GROUP_SOURCES: Record<OwnedGroupKind, GroupSource> = {
  availability: {
    title: 'Store availability',
    tone: always('down'),
    rows: (section) => (section.availability ?? []).map(availabilityRow),
  },
  rankDrops: {
    title: 'Rank drops',
    tone: always('down'),
    rows: (section, country) =>
      section.rankDrops.map((alert) => rankRow(alert, country)),
  },
  rankImprovements: {
    title: 'Rank improvements',
    tone: always('up'),
    rows: (section, country) =>
      section.rankImprovements.map((alert) => rankRow(alert, country)),
  },
  milestones: {
    title: 'Milestones',
    tone: (section) =>
      (section.rankMilestones ?? []).every(
        (alert) => alert.direction === 'entered',
      )
        ? 'up'
        : 'down',
    rows: (section, country) =>
      (section.rankMilestones ?? []).map((alert) =>
        milestoneRow(alert, country),
      ),
  },
  firstRankings: {
    title: 'First rankings',
    tone: always('up'),
    rows: (section, country) =>
      (section.firstRankings ?? []).map((alert) =>
        firstRankingRow(alert, country),
      ),
  },
  overtakes: {
    title: 'Overtaken by competitors',
    tone: always('down'),
    rows: (section, country) =>
      (section.overtakes ?? []).map((alert) => overtakeRow(alert, country)),
  },
  chartMoves: {
    title: 'Chart moves',
    tone: (section) => chartMoveTone(section.chartMoves ?? []),
    rows: (section) => chartMoveRows(section.chartMoves ?? []),
  },
  serpEntrants: {
    title: 'New in the top 10',
    tone: always('neutral'),
    rows: (section, country) =>
      section.serpEntrants.flatMap((alert) => entrantRows(alert, country)),
  },
  changes: {
    title: 'Listing changes',
    tone: always('neutral'),
    rows: (section) => section.changes.flatMap(changeRows),
  },
  ratingDrops: {
    title: 'Rating drops',
    tone: always('down'),
    rows: (section) => (section.ratingDrops ?? []).map(ratingDropRow),
  },
  negativeReviews: {
    title: 'Negative reviews',
    tone: always('down'),
    rows: (section) => section.negativeReviews.map(reviewRow),
  },
  newReviews: {
    title: 'New reviews',
    tone: (section) =>
      reviewsTone(newReviewsOf(section).map((alert) => alert.review.score)),
    rows: (section) => newReviewsOf(section).map(reviewRow),
  },
  reviewSpikes: {
    title: 'Review spikes',
    tone: (section) => reviewSpikeTone(reviewSpikesOf(section)),
    rows: (section) => reviewSpikesOf(section).map(reviewSpikeRow),
  },
  funnelSpikes: {
    title: 'Store funnel spikes',
    tone: always('up'),
    rows: (section) => (section.funnelSpikes ?? []).map(funnelSpikeRow),
  },
  actions: {
    title: 'New actions (suggestions can be wrong, check them first)',
    tone: always('neutral'),
    rows: (section) => section.actions.map(actionRow),
  },
};

interface Build {
  links: ReportLinks;
  caps: ReportCaps;
}

type GroupHead = Omit<ReportGroup, 'rows' | 'total'>;

function capped(
  head: GroupHead,
  rows: ReportRow[],
  caps: ReportCaps,
): ReportGroup {
  const cap = isRankMoveGroup(head.kind)
    ? Math.min(caps.rows, MOVES_PER_APP)
    : caps.rows;
  return { ...head, rows: rows.slice(0, cap), total: rows.length };
}

function reviewScoresOf(section: Section, kind: OwnedGroupKind): number[] {
  switch (kind) {
    case 'negativeReviews':
      return section.negativeReviews.map((alert) => alert.review.score);
    case 'newReviews':
      return newReviewsOf(section).map((alert) => alert.review.score);
    default:
      return [];
  }
}

function groupLink(
  kind: OwnedGroupKind,
  section: Section,
  total: number,
  links: ReportLinks,
): ReportLink | null {
  if (kind === 'chartMoves') {
    return links.charts(section.chartMoves?.[0]?.chart ?? null, total);
  }
  if (kind === 'availability') return null;
  if (kind === 'funnelSpikes') {
    return links.funnelSpikes(section.app.id, total);
  }
  return links.group(
    section.app.id,
    kind,
    total,
    reviewScoresOf(section, kind),
  );
}

function ownedGroups(section: Section, build: Build): ReportGroup[] {
  return OWNED_GROUP_KINDS.flatMap((kind) => {
    const source = GROUP_SOURCES[kind];
    const rows = source.rows(section, section.app.country);
    if (rows.length === 0) return [];
    const link = groupLink(kind, section, rows.length, build.links);
    return [
      capped(
        { kind, title: source.title, tone: source.tone(section), link },
        rows,
        build.caps,
      ),
    ];
  });
}

function identityOf(
  app: Section['app'],
  role: ReportIdentity['role'],
): ReportIdentity {
  return {
    name: appName(app.name),
    iconUrl: app.iconUrl ?? null,
    store: app.store,
    country: app.country,
    role,
  };
}

function shell(
  app: Section['app'],
  role: ReportIdentity['role'],
  build: Build,
): ReportApp {
  return {
    id: app.id,
    identity: identityOf(app, role),
    link: build.links.app(app.id),
    groups: [],
    competitors: [],
    omittedCompetitors: 0,
    competitorsLink: null,
  };
}

function competitorApp(
  competitor: CompetitorSection,
  primaryId: string,
  build: Build,
): ReportApp {
  const availabilityRows = (competitor.availability ?? []).map(availabilityRow);
  const listingChanges = competitor.changes.flatMap(changeRows);
  const groups = [
    capped(
      {
        kind: 'availability',
        title: GROUP_SOURCES.availability.title,
        tone: 'neutral',
        link: null,
      },
      availabilityRows,
      build.caps,
    ),
    capped(
      {
        kind: 'ratingJumps',
        title: 'Rating jumps',
        tone: 'neutral',
        link: null,
      },
      (competitor.ratingSpikes ?? []).map(ratingJumpRow),
      build.caps,
    ),
    capped(
      {
        kind: 'changes',
        title: GROUP_SOURCES.changes.title,
        tone: 'neutral',
        link: build.links.group(primaryId, 'changes', listingChanges.length),
      },
      listingChanges,
      build.caps,
    ),
  ];
  return {
    ...shell(competitor.app, 'competitor', build),
    groups: groups.filter((group) => group.total > 0),
  };
}

function withCompetitors(
  app: ReportApp,
  section: Section,
  build: Build,
): ReportApp {
  const shown = section.competitors.slice(0, build.caps.competitors);
  const omitted = section.competitors.length - shown.length;
  return {
    ...app,
    competitors: shown.map((competitor) =>
      competitorApp(competitor, section.app.id, build),
    ),
    omittedCompetitors: omitted,
    competitorsLink:
      omitted > 0
        ? build.links.competitors(section.app.id, section.competitors.length)
        : null,
  };
}

function reportApp(
  section: Section,
  scope: AlertBatchPayload['scope'] | undefined,
  build: Build,
): ReportApp {
  const app = shell(section.app, 'primary', build);
  const owned =
    scope === 'competitors'
      ? app
      : { ...app, groups: ownedGroups(section, build) };
  return scope === 'owned_apps'
    ? owned
    : withCompetitors(owned, section, build);
}

function headlineOf(payload: AlertBatchPayload): {
  emoji: string;
  headline: string;
} {
  const changes = plural(payload.totals.events, 'change');
  if (payload.scope === 'competitors') {
    return {
      emoji: '🔭',
      headline: `Competitor watch: ${changes} across ${plural(payload.totals.apps, 'competitor')}`,
    };
  }
  const label =
    payload.scope === 'owned_apps' ? 'Daily app update' : 'Daily update';
  return {
    emoji: '📊',
    headline: `${label}: ${changes} across ${plural(payload.totals.apps, 'app')}`,
  };
}

function groupTones(app: ReportApp): GroupTone[] {
  return [
    ...app.groups.map((group) => group.tone),
    ...app.competitors.flatMap(groupTones),
  ];
}

function toneOf(tones: readonly GroupTone[]): ReportTone {
  const up = tones.includes('up');
  const down = tones.includes('down');
  if (up && down) return 'mixed';
  if (up) return 'up';
  if (down) return 'down';
  return 'neutral';
}

export function appTone(app: ReportApp): ReportTone {
  return toneOf(groupTones(app));
}

export function buildReport(
  payload: AlertBatchPayload,
  origin: string | null,
  caps: ReportCaps = DEFAULT_CAPS,
): AlertReport {
  const build = { links: reportLinks(origin), caps };
  const sections = payload.apps.slice(0, caps.apps);
  const apps = sections.map((section) =>
    reportApp(section, payload.scope, build),
  );
  return {
    kind: 'batch',
    event: payload.event,
    ...headlineOf(payload),
    tone: toneOf(apps.flatMap(groupTones)),
    occurredAt: payload.occurredAt,
    window: payload.window,
    dateLabel: formatUtcDateRange(payload.window.from, payload.window.to),
    link: build.links.home,
    apps,
    omittedApps: payload.apps.length - sections.length,
    facts: [],
  };
}

export interface ReportCounts {
  availability: number;
  rankDrops: number;
  rankImprovements: number;
  milestones: number;
  firstRankings: number;
  overtakes: number;
  chartMoves: number;
  serpEntrants: number;
  changes: number;
  ratingDrops: number;
  negativeReviews: number;
  newReviews: number;
  reviewSpikes: number;
  funnelSpikes: number;
  actions: number;
}

export function reportCounts(payload: AlertBatchPayload): ReportCounts {
  const count = (pick: (section: Section) => readonly unknown[] | undefined) =>
    payload.apps.reduce(
      (sum, section) => sum + (pick(section) ?? []).length,
      0,
    );
  return {
    availability: payload.apps.reduce(
      (sum, section) =>
        sum +
        (section.availability ?? []).length +
        section.competitors.reduce(
          (inner, competitor) => inner + (competitor.availability ?? []).length,
          0,
        ),
      0,
    ),
    rankDrops: count((section) => section.rankDrops),
    rankImprovements: count((section) => section.rankImprovements),
    milestones: count((section) => section.rankMilestones),
    firstRankings: count((section) => section.firstRankings),
    overtakes: count((section) => section.overtakes),
    chartMoves: payload.apps.reduce(
      (sum, section) => sum + mergeChartMoves(section.chartMoves ?? []).length,
      0,
    ),
    serpEntrants: count((section) => section.serpEntrants),
    changes: count((section) => section.changes),
    ratingDrops: count((section) => section.ratingDrops),
    negativeReviews: count((section) => section.negativeReviews),
    newReviews: count((section) => section.newReviews),
    reviewSpikes: count((section) => section.reviewSpikes),
    funnelSpikes: count((section) => section.funnelSpikes),
    actions: count((section) => section.actions),
  };
}
