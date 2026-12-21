import {
  actionTitle,
  CHANGE_FIELD_LABELS,
  SOURCE_LOCALE,
  SERP_DEPTH,
  formatUtcDate,
  formatUtcDateRange,
  isRanked,
  listsNoApps,
  type ActionOpenedPayload,
  type AlertBatchPayload,
  type AlertPayload,
  type ChartMovePayload,
  type FunnelSpikePayload,
  type MetadataChangedPayload,
  type RankDroppedPayload,
  type RankFirstPayload,
  type RankMilestonePayload,
  type RankOvertakenPayload,
  type SerpEntrantPayload,
} from '@asobeast/shared';
import { type Translate, translator } from '../../i18n/translator';
import {
  PRIORITY_WORDS,
  appName,
  listPhrase,
  milestonePhrase,
  plural,
  reviewAuthor,
  reviewQuote,
  reviewTone,
  type ReviewAlert,
} from './report-rows';
import { chartName } from './report-chart-moves';
import { funnelSpikeSentence } from './report-funnel-spike';
import { availabilitySentence } from './report-availability';
import { ratingDropSentence } from './report-rating-drop';
import { ratingJumpSentence } from './report-rating-jump';
import { reviewSpikeSentence } from './report-review-spike';
import { storefrontLabel } from './storefront';

export { appName, listPhrase, plural };

const englishAlerts = translator.bind(SOURCE_LOCALE, 'alerts');

export type GranularPayload = Exclude<AlertPayload, AlertBatchPayload>;

export interface Sentence {
  emoji: string;
  text: string;
}

const FUNNEL_SPIKE_EMOJI: Record<FunnelSpikePayload['event'], string> = {
  'funnel.browse_spike': '👀',
  'funnel.install_spike': '📥',
  'funnel.new_market': '🗺️',
};

function rankWord(
  position: number | null,
  depth: number,
  resultCount?: number | null,
): string {
  if (isRanked(position)) return `#${position}`;
  if (listsNoApps(resultCount)) return 'nothing listed';
  return `outside the top ${depth}`;
}

function keywordIn(
  keyword: { text: string; country?: string },
  withFlag: boolean,
): string {
  const market = storefrontLabel(keyword.country ?? null, withFlag);
  return market ? `"${keyword.text}" in ${market}` : `"${keyword.text}"`;
}

function firstRankingSentence(
  alert: RankFirstPayload,
  withFlag: boolean,
  translate: Translate<'alerts'>,
): string {
  const ranking = {
    app: alert.app.name ?? translate('unnamedApp'),
    keyword: alert.keyword.text,
    position: alert.position,
  };
  const market = storefrontLabel(alert.keyword.country, withFlag);
  return market
    ? translate('rankFirstInMarket', { ...ranking, market })
    : translate('rankFirst', ranking);
}

function comparedClause(alert: { fromDate?: string }): string {
  return alert.fromDate
    ? `, compared with the check on ${formatUtcDate(alert.fromDate)}`
    : '';
}

function dropSentence(alert: RankDroppedPayload, withFlag: boolean): string {
  return `${dropMove(alert, withFlag)}${comparedClause(alert)}`;
}

function dropMove(alert: RankDroppedPayload, withFlag: boolean): string {
  const keyword = keywordIn(alert.keyword, withFlag);
  const app = appName(alert.app.name);
  if (isRanked(alert.to)) {
    return `${app} dropped from ${rankWord(alert.from, alert.fromDepth)} to #${alert.to} for ${keyword}`;
  }
  if (listsNoApps(alert.toResultCount)) {
    return `${app} dropped from ${rankWord(alert.from, alert.fromDepth)} for ${keyword}: the store lists no apps for this search`;
  }
  return `${app} fell out of the top ${alert.toDepth} for ${keyword}, from ${rankWord(alert.from, alert.fromDepth)}`;
}

function milestoneEmoji(
  alert: Pick<RankMilestonePayload, 'tier' | 'direction'>,
): string {
  if (alert.direction === 'left') return '🔻';
  return alert.tier === 1 ? '🏆' : '🏅';
}

function overtakeSentence(
  alert: RankOvertakenPayload,
  withFlag: boolean,
): string {
  const app = appName(alert.app.name);
  const rival = appName(alert.competitor.name);
  return `${rival} overtook ${app} for ${keywordIn(alert.keyword, withFlag)}: ${rival} ${rankWord(alert.competitor.from, alert.fromDepth)} → ${rankWord(alert.competitor.to, alert.toDepth)}, ${app} ${rankWord(alert.from, alert.fromDepth)} → ${rankWord(alert.to, alert.toDepth)}${comparedClause(alert)}`;
}

function chartMoveSentence(
  alert: ChartMovePayload,
  withFlag: boolean,
): Sentence {
  const app = appName(alert.app.name);
  const where = `${chartName(alert.chart)} (${storefrontLabel(alert.chart.country, withFlag)})`;
  switch (alert.event) {
    case 'chart.entered':
      return { emoji: '📈', text: `${app} entered ${where}, at #${alert.to}` };
    case 'chart.left':
      return { emoji: '📉', text: `${app} left ${where}, from #${alert.from}` };
    case 'chart.milestone':
      return {
        emoji: alert.direction === 'left' ? '📉' : milestoneEmoji(alert),
        text: `${app} ${milestonePhrase(alert.tier, alert.direction)} in ${where}: ${rankWord(alert.from, alert.depth)} → ${rankWord(alert.to, alert.depth)}`,
      };
    default: {
      const never: never = alert;
      return never;
    }
  }
}

const lowerFirst = (text: string): string =>
  `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

function changeSentence(alert: MetadataChangedPayload): string {
  const fields = [
    ...new Set(
      alert.changes.map((change) =>
        lowerFirst(CHANGE_FIELD_LABELS[change.field]),
      ),
    ),
  ];
  const who = alert.app.isCompetitor
    ? `${appName(alert.app.name)}, a competitor,`
    : appName(alert.app.name);
  return `${who} changed its ${listPhrase(fields)}`;
}

function reviewSentence(alert: ReviewAlert): string {
  const author = reviewAuthor(alert);
  const from = author ? ` from ${author}` : '';
  const version = alert.review.version ? `, v${alert.review.version}` : '';
  return `A ${alert.review.score} star review of ${appName(alert.app.name)}${from}${version}: ${reviewQuote(alert.review.text)}`;
}

const reviewEmoji = (score: number): string =>
  reviewTone(score) === 'down' ? '⚠️' : '⭐';

function entrantSentence(alert: SerpEntrantPayload, withFlag: boolean): string {
  const names = alert.entrants
    .map((entrant) => `#${entrant.position} ${entrant.title}`)
    .join(', ');
  return `New in the top ${SERP_DEPTH} for ${keywordIn(alert.keyword, withFlag)}: ${names}`;
}

function actionSentence(alert: ActionOpenedPayload): string {
  const { priority, rule, impact, reopened } = alert.action;
  const kind = reopened ? 'action reopened' : 'action';
  return `${PRIORITY_WORDS[priority]} priority ${kind} for ${appName(alert.app.name)}: ${actionTitle(rule, alert.evidence)} (impact ${impact})`;
}

export function foldedMilestoneSentence(
  app: string,
  tier: RankMilestonePayload['tier'],
  count: number,
  market: string,
): string {
  const where = market ? ` in ${market}` : '';
  return tier === 1
    ? `${app} lost first place for ${plural(count, 'keyword')}${where}`
    : `${app} lost ${count} top ${tier} spot${count === 1 ? '' : 's'}${where}`;
}

export function sentenceOf(
  payload: GranularPayload,
  withFlag: boolean,
  translate: Translate<'alerts'> = englishAlerts,
): Sentence {
  switch (payload.event) {
    case 'rank.dropped':
      return { emoji: '📉', text: dropSentence(payload, withFlag) };
    case 'rank.improved':
      return {
        emoji: '📈',
        text: `${appName(payload.app.name)} climbed from ${rankWord(payload.from, payload.fromDepth, payload.fromResultCount)} to ${rankWord(payload.to, payload.toDepth)} for ${keywordIn(payload.keyword, withFlag)}${comparedClause(payload)}`,
      };
    case 'rank.milestone':
      return {
        emoji: milestoneEmoji(payload),
        text: `${appName(payload.app.name)} ${milestonePhrase(payload.tier, payload.direction)} for ${keywordIn(payload.keyword, withFlag)}: ${rankWord(payload.from, payload.fromDepth, payload.fromResultCount)} → ${rankWord(payload.to, payload.toDepth, payload.toResultCount)}${comparedClause(payload)}`,
      };
    case 'rank.first':
      return {
        emoji: '✨',
        text: firstRankingSentence(payload, withFlag, translate),
      };
    case 'rank.overtaken':
      return { emoji: '⚔️', text: overtakeSentence(payload, withFlag) };
    case 'metadata.changed':
      return { emoji: '📝', text: changeSentence(payload) };
    case 'review.negative':
      return { emoji: '⚠️', text: reviewSentence(payload) };
    case 'review.new':
      return {
        emoji: reviewEmoji(payload.review.score),
        text: reviewSentence(payload),
      };
    case 'rating.dropped':
      return {
        emoji: '📉',
        text: ratingDropSentence(
          payload,
          appName(payload.app.name),
          storefrontLabel(payload.country, withFlag),
          (country) => storefrontLabel(country, withFlag),
        ),
      };
    case 'review.spike':
      return {
        emoji: '💬',
        text: reviewSpikeSentence(payload, appName(payload.app.name)),
      };
    case 'app.delisted':
    case 'app.unlisted_market':
      return {
        emoji: payload.event === 'app.delisted' ? '🚫' : '🌍',
        text: availabilitySentence(
          payload,
          appName(payload.app.name),
          storefrontLabel(payload.country, withFlag),
          payload.event === 'app.unlisted_market'
            ? storefrontLabel(payload.market, withFlag)
            : '',
        ),
      };
    case 'serp.entrant':
      return { emoji: '🆕', text: entrantSentence(payload, withFlag) };
    case 'action.opened':
      return { emoji: '🎯', text: actionSentence(payload) };
    case 'chart.entered':
    case 'chart.left':
    case 'chart.milestone':
      return chartMoveSentence(payload, withFlag);
    case 'funnel.browse_spike':
    case 'funnel.install_spike':
    case 'funnel.new_market':
      return {
        emoji: FUNNEL_SPIKE_EMOJI[payload.event],
        text: funnelSpikeSentence(payload, withFlag, translate),
      };
    case 'competitor.rating_spike':
      return { emoji: '🌟', text: ratingJumpSentence(payload, translate) };
    case 'digest.weekly':
      return {
        emoji: '🗓️',
        text: `Weekly digest: ${plural(payload.apps.length, 'app')}, ${formatUtcDateRange(payload.window.from, payload.window.to)}`,
      };
    default: {
      const never: never = payload;
      return never;
    }
  }
}
