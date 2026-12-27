import {
  formatInstantIn,
  isAvailabilityPayload,
  isChartMovePayload,
  isFunnelSpikePayload,
} from '@asobeast/shared';
import type {
  AlertReport,
  ReportGroup,
  ReportApp,
  ReportIdentity,
  ReportLink,
  ReportTone,
} from './report';
import { UTC_READER, type MomentReader } from './moment-reader';
import { factsOf } from './report-facts';
import { reportLinks, type ReportLinks } from './report-links';
import { availabilityTone } from './report-availability';
import { reviewSpikeTone } from './report-review-spike';
import { changeRows, reviewTone } from './report-rows';
import { appName, sentenceOf, type GranularPayload } from './report-sentences';

type AppPayload = Extract<GranularPayload, { app: unknown }>;

function roleOf(payload: AppPayload): ReportIdentity['role'] {
  const scoped =
    payload.event === 'metadata.changed' ||
    payload.event === 'competitor.rating_spike' ||
    isAvailabilityPayload(payload);
  return scoped && payload.app.isCompetitor === true ? 'competitor' : 'primary';
}

function changeGroups(payload: AppPayload, links: ReportLinks): ReportGroup[] {
  if (payload.event !== 'metadata.changed') return [];
  const rows = changeRows(payload);
  return [
    {
      kind: 'changes',
      title: 'Listing changes',
      tone: 'neutral',
      rows,
      total: rows.length,
      link: links.group(payload.app.id, 'changes', rows.length),
    },
  ];
}

function alertApp(payload: AppPayload, links: ReportLinks): ReportApp {
  const { app } = payload;
  return {
    id: app.id,
    identity: {
      name: appName(app.name),
      iconUrl: app.iconUrl ?? null,
      store: app.store ?? null,
      country: app.country ?? null,
      role: roleOf(payload),
    },
    link: links.app(app.id),
    groups: changeGroups(payload, links),
    competitors: [],
    omittedCompetitors: 0,
    competitorsLink: null,
  };
}

function linkOf(
  payload: GranularPayload,
  links: ReportLinks,
): ReportLink | null {
  if (isChartMovePayload(payload)) {
    return links.chart(payload.chart, payload.date);
  }
  if (payload.event === 'action.opened') return links.action(payload.link);
  if (payload.event === 'review.new') {
    return links.reviews(payload.app.id, payload.review.score);
  }
  if (payload.event === 'rating.dropped') {
    return links.ratingDrop(payload.app.id, payload.actionId);
  }
  if (payload.event === 'review.spike') {
    return links.appReviews(payload.app.id);
  }
  if (payload.event === 'competitor.rating_spike') {
    return links.ratings(payload.app.id);
  }
  if ('app' in payload) return links.app(payload.app.id);
  return links.home;
}

function toneOf(payload: GranularPayload): ReportTone {
  if (isFunnelSpikePayload(payload)) return 'up';
  switch (payload.event) {
    case 'rank.dropped':
    case 'rank.overtaken':
    case 'review.negative':
      return 'down';
    case 'rank.improved':
    case 'rank.first':
    case 'chart.entered':
      return 'up';
    case 'chart.left':
      return 'down';
    case 'rank.milestone':
    case 'chart.milestone':
      return payload.direction === 'entered' ? 'up' : 'down';
    case 'review.new':
      return reviewTone(payload.review.score);
    case 'rating.dropped':
      return 'down';
    case 'review.spike':
      return reviewSpikeTone([payload]);
    case 'app.delisted':
    case 'app.unlisted_market':
      return availabilityTone(payload);
    default:
      return 'neutral';
  }
}

export function buildAlert(
  payload: GranularPayload,
  origin: string | null,
  withFlag = true,
  reader: MomentReader = UTC_READER,
): AlertReport {
  const links = reportLinks(origin);
  const sentence = sentenceOf(payload, withFlag);
  return {
    kind: 'single',
    event: payload.event,
    headline: sentence.text,
    emoji: sentence.emoji,
    tone: toneOf(payload),
    occurredAt: payload.occurredAt,
    window: payload.event === 'digest.weekly' ? payload.window : null,
    dateLabel: formatInstantIn(
      payload.occurredAt,
      reader.timeZone,
      reader.clock,
    ),
    link: linkOf(payload, links),
    apps: 'app' in payload ? [alertApp(payload, links)] : [],
    omittedApps: 0,
    facts: factsOf(payload, withFlag),
  };
}
