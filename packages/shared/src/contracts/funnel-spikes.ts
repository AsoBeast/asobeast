import type { Store } from '../index';
import type { AlertAppIdentity } from './changes';

export const FUNNEL_SIGNALS = ['browse', 'install', 'newMarket'] as const;
export type FunnelSignal = (typeof FUNNEL_SIGNALS)[number];

export interface FunnelSpike {
  signal: FunnelSignal;
  from: string;
  to: string;
  peak: { date: string; value: number };
  usual: number;
}

export interface FunnelSpikeReport {
  appId: string;
  store: Store;
  country: string | null;
  connected: boolean;
  judgedThrough: string | null;
  spikes: FunnelSpike[];
}

export const FUNNEL_SPIKE_EVENTS = [
  'funnel.browse_spike',
  'funnel.install_spike',
  'funnel.new_market',
] as const;

export interface FunnelSpikeLevel {
  value: number;
  usual: number;
}

export interface FunnelSpikeMarket extends FunnelSpikeLevel {
  country: string;
}

export type FunnelSpikeEvidence =
  { kind: 'story'; title: string | null } | { kind: 'nomination' };

export interface FunnelSpikePayload {
  event: (typeof FUNNEL_SPIKE_EVENTS)[number];
  occurredAt: string;
  app: { id: string; name: string | null; store: Store } & AlertAppIdentity;
  date: string;
  total: FunnelSpikeLevel | null;
  markets: FunnelSpikeMarket[];
  evidence: FunnelSpikeEvidence | null;
}

export function isFunnelSpikePayload(payload: {
  event: string;
}): payload is FunnelSpikePayload {
  return FUNNEL_SPIKE_EVENTS.some((event) => event === payload.event);
}

export type FunnelSpikeHeadline = FunnelSpikeLevel & { country: string | null };

export function spikeHeadline({
  total,
  markets,
}: Pick<FunnelSpikePayload, 'total' | 'markets'>): FunnelSpikeHeadline | null {
  return total && markets.length !== 1
    ? { ...total, country: null }
    : (markets.at(0) ?? null);
}

export function spikeCountry(
  payload: Pick<FunnelSpikePayload, 'event' | 'total' | 'markets'>,
): string | null {
  if (payload.event !== 'funnel.new_market') {
    return spikeHeadline(payload)?.country ?? null;
  }
  const { markets } = payload;
  return markets.length === 1 ? markets[0].country : null;
}
