import {
  formatUtcDate,
  type FunnelSpikeEvidence,
  type FunnelSpikeLevel,
  type FunnelSpikeMarket,
  type FunnelSpikePayload,
  type Store,
} from '@asobeast/shared';
import type { Translate } from '../../i18n/translator';
import type { ReportFact } from './report';
import { appName, listPhrase } from './report-rows';
import { storefrontLabel } from './storefront';

type JumpEvent = Exclude<FunnelSpikePayload['event'], 'funnel.new_market'>;

const JUMP_METRICS: Record<JumpEvent, Record<Store, string>> = {
  'funnel.browse_spike': {
    APP_STORE: 'browseImpressions',
    GOOGLE_PLAY: 'browseVisitors',
  },
  'funnel.install_spike': {
    APP_STORE: 'getTaps',
    GOOGLE_PLAY: 'acquisitions',
  },
};

const SEPARATOR = ' · ';

const count = (value: number): string =>
  Math.round(value).toLocaleString('en-US');

function headlineLevel({
  total,
  markets,
}: FunnelSpikePayload): FunnelSpikeLevel & { country?: string } {
  return total && markets.length !== 1 ? total : markets[0];
}

export function funnelSpikeSentence(
  alert: FunnelSpikePayload,
  withFlag: boolean,
  translate: Translate<'alerts'>,
): string {
  const date = formatUtcDate(alert.date);
  const { store } = alert.app;
  const app = appName(alert.app.name);
  if (alert.event === 'funnel.new_market') {
    return translate('funnelNewMarket', {
      app,
      date,
      store,
      markets: listPhrase(
        alert.markets.map(({ country }) => storefrontLabel(country, withFlag)),
      ),
      value: count(alert.markets.reduce((sum, { value }) => sum + value, 0)),
    });
  }
  const { value, usual, country } = headlineLevel(alert);
  const jump = { app, date, metric: JUMP_METRICS[alert.event][store] };
  const market = storefrontLabel(country ?? null, withFlag);
  if (usual < 1) {
    const fromNone = { ...jump, value: count(value) };
    return market
      ? translate('funnelSpikeFromNoneInMarket', { ...fromNone, market })
      : translate('funnelSpikeFromNone', fromNone);
  }
  const spike = { ...jump, times: count(value / usual) };
  return market
    ? translate('funnelSpikeInMarket', { ...spike, market })
    : translate('funnelSpike', spike);
}

const levelText = ({ value, usual }: FunnelSpikeLevel): string =>
  usual < 1 ? count(value) : `${count(value)}, usually ${count(usual)}`;

const marketsText = (markets: readonly FunnelSpikeMarket[]): string =>
  markets
    .map((market) => `${market.country.toUpperCase()} ${levelText(market)}`)
    .join(SEPARATOR);

function evidenceText(evidence: FunnelSpikeEvidence): string {
  if (evidence.kind === 'nomination') {
    return 'A featuring nomination you submitted covers this day';
  }
  const title = evidence.title ? `, "${evidence.title}"` : '';
  return `The store lists a new story${title}`;
}

export function funnelSpikeDetail({
  markets,
  evidence,
}: FunnelSpikePayload): string | null {
  const parts = [
    marketsText(markets),
    evidence ? evidenceText(evidence) : '',
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(SEPARATOR) : null;
}

export function funnelSpikeFacts({
  date,
  total,
  markets,
  evidence,
}: FunnelSpikePayload): ReportFact[] {
  return [
    { label: 'Day', value: formatUtcDate(date) },
    ...(total ? [{ label: 'All markets', value: levelText(total) }] : []),
    ...(markets.length > 0
      ? [{ label: 'Countries', value: marketsText(markets) }]
      : []),
    ...(evidence ? [{ label: 'Evidence', value: evidenceText(evidence) }] : []),
  ];
}
