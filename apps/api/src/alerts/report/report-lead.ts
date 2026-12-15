import {
  countChars,
  truncateChars,
  type AlertBatchAppSection,
  type AlertBatchPayload,
  type RankMilestonePayload,
} from '@asobeast/shared';
import {
  appName,
  foldedMilestoneSentence,
  plural,
  sentenceOf,
  type GranularPayload,
} from './report-sentences';
import { storefrontLabel } from './storefront';

export const LEAD_MAX_CHARS = 100;

interface Lead {
  text: string;
  covered: number;
}

type LeadSource = (section: AlertBatchAppSection) => readonly GranularPayload[];

const milestonesOf = (section: AlertBatchAppSection) =>
  section.rankMilestones ?? [];

const left = (section: AlertBatchAppSection) =>
  milestonesOf(section).filter((alert) => alert.direction === 'left');

const entered = (section: AlertBatchAppSection) =>
  milestonesOf(section).filter((alert) => alert.direction === 'entered');

const LEAD_PRIORITY: readonly LeadSource[] = [
  (section) => section.availability ?? [],
  left,
  (section) => section.rankDrops ?? [],
  (section) => section.ratingDrops ?? [],
  (section) => section.reviewSpikes ?? [],
  (section) => section.negativeReviews ?? [],
  (section) => section.overtakes ?? [],
  entered,
  (section) => section.firstRankings ?? [],
  (section) => section.funnelSpikes ?? [],
  (section) => section.rankImprovements ?? [],
  (section) => section.chartMoves ?? [],
  (section) => section.changes ?? [],
  (section) => section.serpEntrants ?? [],
  (section) => section.actions ?? [],
  (section) => section.newReviews ?? [],
];

const isLeftMilestone = (
  payload: GranularPayload,
): payload is RankMilestonePayload =>
  payload.event === 'rank.milestone' && payload.direction === 'left';

function foldedLead(
  first: RankMilestonePayload,
  section: AlertBatchAppSection,
): Lead {
  const country = first.keyword.country ?? null;
  const folded = left(section).filter(
    (alert) =>
      alert.tier === first.tier && (alert.keyword.country ?? null) === country,
  );
  return {
    text: foldedMilestoneSentence(
      appName(section.app.name),
      first.tier,
      folded.length,
      storefrontLabel(country, false),
    ),
    covered: folded.length,
  };
}

function leadRow(
  payload: AlertBatchPayload,
): { first: GranularPayload; section: AlertBatchAppSection } | null {
  for (const source of LEAD_PRIORITY) {
    for (const section of payload.apps) {
      const [first] = source(section);
      if (first) return { first, section };
    }
  }
  return null;
}

const MIN_KEPT = LEAD_MAX_CHARS / 2;

function cutAt(head: string, separator: string, minKept: number): string {
  const at = head.lastIndexOf(separator);
  return at >= minKept ? head.slice(0, at) : '';
}

function openQuoteAt(head: string): number {
  const quotes = head.split('"').length - 1;
  return quotes % 2 === 1 ? head.lastIndexOf('"') : -1;
}

function clipped(text: string): string {
  if (countChars(text) <= LEAD_MAX_CHARS) return text;
  const head = truncateChars(text, LEAD_MAX_CHARS - 1);
  const minKept = Math.max(MIN_KEPT, openQuoteAt(head) + 2);
  const kept = cutAt(head, ', ', minKept) || cutAt(head, ' ', minKept) || head;
  return `${kept.replace(/[\s,;:]+$/, '')}…`;
}

export function leadOf(payload: AlertBatchPayload): string | null {
  if (payload.scope !== 'owned_apps') return null;
  const row = leadRow(payload);
  if (!row) return null;
  const lead: Lead = isLeftMilestone(row.first)
    ? foldedLead(row.first, row.section)
    : { text: sentenceOf(row.first, false).text, covered: 1 };
  const rest = payload.totals.events - lead.covered;
  const suffix = rest > 0 ? ` and ${plural(rest, 'more change')}` : '';
  return clipped(`${lead.text}${suffix}`.replace(/\s+/g, ' ').trim());
}
