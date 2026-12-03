import type { Store } from '../index';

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
