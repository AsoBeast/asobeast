import type { AlertBatchPayload, AlertPayload } from '@asobeast/shared';
import type { ReactElement } from 'react';
import { renderEmail, type EmailContent } from '../mail/render-email';
import { AlertEmail } from './emails/alert-email';
import { alertFooterText, type AlertEmailContext } from './emails/alert-footer';
import { alertIntroText } from './emails/alert-intro';
import { ReportEmail } from './emails/report-email';
import type { Stat } from './emails/stat-grid';
import type { AlertReport } from './report/report';
import { buildAlert } from './report/build-alert';
import {
  buildReport,
  DEFAULT_CAPS,
  reportCounts,
  type ReportCaps,
} from './report/build-report';
import { UTC_READER } from './report/moment-reader';
import { plural, type GranularPayload } from './report/report-sentences';
import { leadOf } from './report/report-lead';
import { reportText } from './report/report-text';

const WITHOUT_LINKS: AlertEmailContext = { origin: null, unsubscribe: null };

export const HTML_BUDGET_BYTES = 90_000;

const HTML_TIERS: readonly ReportCaps[] = [
  DEFAULT_CAPS,
  { apps: 10, competitors: 10, rows: 10 },
  { apps: 10, competitors: 5, rows: 5 },
  { apps: 10, competitors: 3, rows: 3 },
  { apps: 10, competitors: 1, rows: 1 },
  { apps: 5, competitors: 1, rows: 1 },
  { apps: 3, competitors: 1, rows: 1 },
  { apps: 0, competitors: 0, rows: 0 },
];

function withIntro(text: string, context: AlertEmailContext): string {
  const intro = alertIntroText(context);
  if (!intro) return text;
  const [headline, ...rest] = text.split('\n');
  return [headline, intro, ...rest].join('\n');
}

const withFooter = (text: string, context: AlertEmailContext): string =>
  `${withIntro(text, context)}\n\n${alertFooterText(context)}`;

const UTC_DAYS_NOTE = 'Days in UTC';

const withUtcDaysNote = (report: AlertReport): AlertReport => ({
  ...report,
  dateLabel: `${report.dateLabel} · ${UTC_DAYS_NOTE}`,
});

function mailedAlert(
  payload: GranularPayload,
  { origin, reader = UTC_READER }: AlertEmailContext,
): AlertReport {
  const report = buildAlert(payload, origin, false, reader);
  return report.window || reader.timeZone !== UTC_READER.timeZone
    ? withUtcDaysNote(report)
    : report;
}

const mailedReport = (
  payload: AlertBatchPayload,
  { origin }: AlertEmailContext,
  caps?: ReportCaps,
): AlertReport => withUtcDaysNote(buildReport(payload, origin, caps));

export function alertEmailElement(
  payload: GranularPayload,
  context: AlertEmailContext,
): ReactElement {
  return (
    <AlertEmail report={mailedAlert(payload, context)} context={context} />
  );
}

export async function formatEmail(
  payload: AlertPayload,
  context: AlertEmailContext = WITHOUT_LINKS,
): Promise<EmailContent> {
  if (payload.event === 'alerts.batch') {
    return formatBatchEmail(payload, context);
  }
  const report = mailedAlert(payload, context);
  return renderEmail(
    `[asobeast] ${report.headline}`,
    <AlertEmail report={report} context={context} />,
    withFooter(reportText(report), context),
  );
}

function ownedStats(payload: AlertBatchPayload): Stat[] {
  const counts = reportCounts(payload);
  const stats: Stat[] = [
    { label: 'Store availability', value: counts.availability, tone: 'down' },
    { label: 'Rank drops', value: counts.rankDrops, tone: 'down' },
    { label: 'Rank improvements', value: counts.rankImprovements, tone: 'up' },
    { label: 'Overtaken', value: counts.overtakes, tone: 'down' },
    { label: 'Milestones', value: counts.milestones, tone: 'neutral' },
    { label: 'Chart moves', value: counts.chartMoves, tone: 'neutral' },
    { label: 'First rankings', value: counts.firstRankings, tone: 'up' },
    { label: 'New in the top 10', value: counts.serpEntrants, tone: 'neutral' },
    { label: 'Listing changes', value: counts.changes, tone: 'neutral' },
    { label: 'Negative reviews', value: counts.negativeReviews, tone: 'down' },
    { label: 'New reviews', value: counts.newReviews, tone: 'neutral' },
    { label: 'Rating drops', value: counts.ratingDrops, tone: 'down' },
    { label: 'Review spikes', value: counts.reviewSpikes, tone: 'neutral' },
    { label: 'Store funnel spikes', value: counts.funnelSpikes, tone: 'up' },
    { label: 'New actions', value: counts.actions, tone: 'neutral' },
  ];
  return stats.filter((stat) => stat.value > 0);
}

function ownedSummary(payload: AlertBatchPayload): string {
  const counts = reportCounts(payload);
  const entries: Array<[number, string]> = [
    [counts.rankDrops, 'rank drop'],
    [counts.rankImprovements, 'rank improvement'],
    [counts.serpEntrants, 'top 10 entrant'],
    [counts.changes, 'listing change'],
    [counts.negativeReviews, 'negative review'],
    [counts.newReviews, 'new review'],
    [counts.actions, 'new action'],
    [counts.milestones, 'milestone'],
    [counts.firstRankings, 'first ranking'],
    [counts.overtakes, 'overtake'],
    [counts.chartMoves, 'chart move'],
    [counts.ratingDrops, 'rating drop'],
    [counts.reviewSpikes, 'review spike'],
    [counts.funnelSpikes, 'store funnel spike'],
    [counts.availability, 'availability change'],
  ];
  return entries
    .filter(([count]) => count > 0)
    .map(([count, word]) => plural(count, word))
    .join(' · ');
}

function batchPreview(payload: AlertBatchPayload, report: AlertReport): string {
  const summary = payload.scope === 'owned_apps' ? ownedSummary(payload) : '';
  return summary === '' ? report.dateLabel : `Summary: ${summary}`;
}

function reportElement(
  payload: AlertBatchPayload,
  report: AlertReport,
  context: AlertEmailContext,
): ReactElement {
  return (
    <ReportEmail
      headline={report.headline}
      preview={batchPreview(payload, report)}
      stats={payload.scope === 'owned_apps' ? ownedStats(payload) : []}
      window={report.dateLabel}
      apps={report.apps}
      omittedApps={report.omittedApps}
      link={report.link}
      context={context}
    />
  );
}

export function batchEmailElement(
  payload: AlertBatchPayload,
  context: AlertEmailContext,
): ReactElement {
  return reportElement(payload, mailedReport(payload, context), context);
}

interface BatchParts {
  subject: string;
  text: string;
}

async function fittingReport(
  payload: AlertBatchPayload,
  context: AlertEmailContext,
  parts: BatchParts,
  tier = 0,
): Promise<EmailContent> {
  const report = mailedReport(payload, context, HTML_TIERS[tier]);
  const email = await renderEmail(
    parts.subject,
    reportElement(payload, report, context),
    parts.text,
  );
  const smallerTier = tier + 1 < HTML_TIERS.length;
  return smallerTier && Buffer.byteLength(email.html) > HTML_BUDGET_BYTES
    ? fittingReport(payload, context, parts, tier + 1)
    : email;
}

const subjectOf = (line: string): string =>
  `[asobeast] ${line.replace(/\s+/g, ' ').trim()}`;

export function formatBatchEmail(
  payload: AlertBatchPayload,
  context: AlertEmailContext = WITHOUT_LINKS,
): Promise<EmailContent> {
  const report = mailedReport(payload, context);
  const text = withFooter(reportText(report), context);
  const subject = subjectOf(leadOf(payload) ?? report.headline);
  return fittingReport(payload, context, { subject, text });
}
