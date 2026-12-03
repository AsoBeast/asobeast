import type {
  FunnelSignal,
  FunnelSpikeEvidence,
  FunnelSpikeLevel,
  FunnelSpikeMarket,
  FunnelSpikePayload,
} from '@asobeast/shared';
import type { ScopeSpike } from './funnel-spikes';

export const SPIKE_ALERT_MARKETS = 5;

const EVENTS: Record<FunnelSignal, FunnelSpikePayload['event']> = {
  browse: 'funnel.browse_spike',
  install: 'funnel.install_spike',
  newMarket: 'funnel.new_market',
};

export interface SpikingDay {
  app: FunnelSpikePayload['app'];
  date: string;
  spikes: readonly ScopeSpike[];
  evidence: FunnelSpikeEvidence | null;
  now: Date;
}

const levelOf = ({ value, usual }: ScopeSpike): FunnelSpikeLevel => ({
  value,
  usual,
});

const marketsOf = (spikes: readonly ScopeSpike[]): FunnelSpikeMarket[] =>
  spikes
    .flatMap((spike) =>
      spike.country === null
        ? []
        : [{ country: spike.country, ...levelOf(spike) }],
    )
    .sort((a, b) => b.value - a.value)
    .slice(0, SPIKE_ALERT_MARKETS);

export function funnelSpikePayloads({
  app,
  date,
  spikes,
  evidence,
  now,
}: SpikingDay): FunnelSpikePayload[] {
  return [...new Set(spikes.map(({ signal }) => signal))].map((signal) => {
    const raised = spikes.filter((spike) => spike.signal === signal);
    const total = raised.find(({ country }) => country === null);
    return {
      event: EVENTS[signal],
      occurredAt: now.toISOString(),
      app,
      date,
      total: total ? levelOf(total) : null,
      markets: marketsOf(raised),
      evidence,
    };
  });
}
