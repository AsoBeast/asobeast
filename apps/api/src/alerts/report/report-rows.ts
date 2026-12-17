import {
  actionTitle,
  CHANGE_FIELD_LABELS,
  NO_APPS_LABEL,
  countChars,
  isRanked,
  listsNoApps,
  truncateChars,
  type ActionOpenedPayload,
  type ActionPriority,
  type ChangeField,
  type MetadataChangedPayload,
  type RankDroppedPayload,
  type RankFirstPayload,
  type RankImprovedPayload,
  type RankMilestoneDirection,
  type RankMilestonePayload,
  type RankMilestoneTier,
  type RankOvertakenPayload,
  type ReviewNegativePayload,
  type ReviewNewPayload,
  type SerpEntrantPayload,
} from '@asobeast/shared';
import { actionScopeLine } from '../action-lines';
import type { GroupTone, ReportRow } from './report';

export type ReviewAlert = ReviewNegativePayload | ReviewNewPayload;

const VALUE_MAX = 80;

export function plural(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? '' : 's'}`;
}

export const appName = (name: string | null | undefined): string =>
  name ?? 'An app';

export function listPhrase(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export const EMPTY_VALUE = '—';
const NO_REVIEW_TEXT = 'no written review';

const QUOTED_FIELDS: ReadonlySet<ChangeField> = new Set([
  'title',
  'subtitle',
  'summary',
  'description',
  'whatsNew',
  'screenshotCaptions',
]);

export const PRIORITY_WORDS: Record<ActionPriority, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

interface KeywordText {
  text: string;
  country?: string;
}

export function rankCell(
  position: number | null,
  depth: number,
  resultCount?: number | null,
): string {
  if (isRanked(position)) return `#${position}`;
  if (listsNoApps(resultCount)) return NO_APPS_LABEL;
  return `>${depth}`;
}

export function keywordCell(
  keyword: KeywordText,
  appCountry: string | null,
): string {
  const { text, country } = keyword;
  if (!country) return text;
  return appCountry?.toLowerCase() === country.toLowerCase()
    ? text
    : `${text} (${country.toUpperCase()})`;
}

export function clip(value: string | null): string {
  if (value === null) return EMPTY_VALUE;
  const text = value.replace(/\s+/g, ' ').trim();
  return countChars(text) > VALUE_MAX
    ? `${truncateChars(text, VALUE_MAX - 1)}…`
    : text;
}

export function stars(score: number): string {
  return '★'.repeat(score) + '☆'.repeat(Math.max(0, 5 - score));
}

export function reviewQuote(text: string): string {
  return text.trim().length > 0 ? `"${clip(text)}"` : NO_REVIEW_TEXT;
}

export function milestonePhrase(
  tier: RankMilestoneTier,
  direction: RankMilestoneDirection,
): string {
  if (tier === 1) {
    return direction === 'entered' ? 'reached first place' : 'lost first place';
  }
  return direction === 'entered'
    ? `entered the top ${tier}`
    : `left the top ${tier}`;
}

export function rankRow(
  alert: RankDroppedPayload | RankImprovedPayload,
  appCountry: string | null,
): ReportRow {
  const fromCount =
    'fromResultCount' in alert ? alert.fromResultCount : undefined;
  const toCount = 'toResultCount' in alert ? alert.toResultCount : undefined;
  return {
    kind: 'move',
    label: keywordCell(alert.keyword, appCountry),
    from: rankCell(alert.from, alert.fromDepth, fromCount),
    to: rankCell(alert.to, alert.toDepth, toCount),
    note: null,
  };
}

export function milestoneRow(
  alert: RankMilestonePayload,
  appCountry: string | null,
): ReportRow {
  return {
    kind: 'move',
    label: keywordCell(alert.keyword, appCountry),
    from: rankCell(alert.from, alert.fromDepth, alert.fromResultCount),
    to: rankCell(alert.to, alert.toDepth, alert.toResultCount),
    note: milestonePhrase(alert.tier, alert.direction),
  };
}

const textRow = (text: string, detail: string | null = null): ReportRow => ({
  kind: 'text',
  text,
  detail,
});

export function firstRankingRow(
  alert: RankFirstPayload,
  appCountry: string | null,
): ReportRow {
  return textRow(
    `${keywordCell(alert.keyword, appCountry)}  ${rankCell(alert.position, alert.depth)}`,
  );
}

export function overtakeRow(
  alert: RankOvertakenPayload,
  appCountry: string | null,
): ReportRow {
  const rival = alert.competitor;
  const moves = [
    `${rival.name ?? 'A competitor'} ${rankCell(rival.from, alert.fromDepth)} → ${rankCell(rival.to, alert.toDepth)}`,
    `you ${rankCell(alert.from, alert.fromDepth)} → ${rankCell(alert.to, alert.toDepth)}`,
  ];
  return textRow(
    `${keywordCell(alert.keyword, appCountry)} · ${moves.join(', ')}`,
  );
}

export function entrantRows(
  alert: SerpEntrantPayload,
  appCountry: string | null,
): ReportRow[] {
  const keyword = keywordCell(alert.keyword, appCountry);
  return alert.entrants.map((entrant) =>
    textRow(
      `${keyword} · #${entrant.position} ${entrant.title}${entrant.isCompetitor ? ' (competitor)' : ''}`,
    ),
  );
}

function changeValue(field: ChangeField, value: string | null): string {
  if (value === null) return EMPTY_VALUE;
  return QUOTED_FIELDS.has(field) ? `"${clip(value)}"` : clip(value);
}

export function changeRows(alert: MetadataChangedPayload): ReportRow[] {
  return alert.changes.map(({ field, before, after }): ReportRow => {
    if (field === 'icon') {
      return {
        kind: 'image',
        field: 'Icon changed',
        beforeUrl: before,
        afterUrl: after,
      };
    }
    if (field === 'screenshotImages') {
      return textRow('Screenshots replaced or reordered');
    }
    return {
      kind: 'change',
      field: CHANGE_FIELD_LABELS[field],
      before: changeValue(field, before),
      after: changeValue(field, after),
    };
  });
}

export function reviewAuthor(alert: ReviewAlert): string | null {
  const author =
    alert.event === 'review.new' ? alert.review.author?.trim() : undefined;
  return author ? clip(author) : null;
}

export function reviewTone(score: number): GroupTone {
  if (score >= 4) return 'up';
  if (score <= 2) return 'down';
  return 'neutral';
}

export function reviewsTone(scores: readonly number[]): GroupTone {
  const tones = new Set(scores.map(reviewTone));
  return tones.size === 1 ? [...tones][0] : 'neutral';
}

export function reviewRow(alert: ReviewAlert): ReportRow {
  const { score, text, version } = alert.review;
  const author = reviewAuthor(alert);
  const parts = [`${stars(score)} ${reviewQuote(text)}`];
  if (author) parts.push(author);
  if (version) parts.push(`v${version}`);
  return textRow(parts.join(' · '));
}

export function actionRow(alert: ActionOpenedPayload): ReportRow {
  const { priority, rule, impact, reopened } = alert.action;
  const parts = [
    PRIORITY_WORDS[priority],
    actionTitle(rule, alert.evidence),
    `impact ${impact}`,
  ];
  if (reopened) parts.push('reopened');
  return textRow(parts.join(' · '), actionScopeLine(alert));
}
