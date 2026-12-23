import { Store } from '@prisma/client';
import { DEFAULT_WORKSPACE_ID } from '../../../src/common/tenancy/default-workspace';

export const BENCH_SIZES = ['S', 'M', 'L'] as const;
export type BenchSize = (typeof BENCH_SIZES)[number];
export type Persona = 'operator' | 'typical' | 'portfolio';
export type StatsMode = 'stale' | 'fresh';

export interface AppShape {
  key: string;
  store: Store;
  markets: string[];
  keywordsPerMarket: number;
  competitors: number;
  historyDays: number;
  pooled: boolean;
}

export interface WorkspaceShape {
  id: string;
  persona: Persona | null;
  apps: AppShape[];
}

export interface DatasetShape {
  label: BenchSize | 'base';
  workspaces: WorkspaceShape[];
  poolPerMarket: number;
  chartCountries: string[];
  chartGenres: number;
  globals: boolean;
}

export const RETENTION_DAYS = {
  rankings: 365,
  serp: 90,
  serpDeep: 30,
  snapshots: 180,
  shelves: 365,
  categoryRanks: 365,
  charts: 365,
  deliveries: 30,
} as const;
export const PAST_RETENTION_DAYS = 1;
export const OPERATOR_HISTORY_DAYS =
  RETENTION_DAYS.rankings + PAST_RETENTION_DAYS;
export const MAX_ROWS_PER_INSERT = 400_000;
export const SHAPE_KEYWORDS_PER_SERP_CHUNK = 150;

interface OperatorApp {
  index: 0 | 1;
  markets: string[];
  keywordsPerMarket: number;
  competitors: number;
}

interface SizeSpec {
  operatorApps: OperatorApp[];
  operatorHistory: number;
  lightWorkspaces: number;
  lightKeywords: number;
  lightCompetitors: number;
  lightHistory: (index: number) => number;
  portfolio: boolean;
  poolPerMarket: number;
  chartCountries: string[];
  chartGenres: number;
}

const PORTFOLIO_APPS = 12;
const PORTFOLIO_MARKETS: Record<Store, string[]> = {
  [Store.APP_STORE]: ['us', 'gb'],
  [Store.GOOGLE_PLAY]: ['us', 'gb', 'de'],
};

const spreadHistory = (index: number): number => 30 + ((index * 7919) % 336);

const SIZE_SPECS: Record<BenchSize, SizeSpec> = {
  S: {
    operatorApps: [
      {
        index: 0,
        markets: ['us', 'gb'],
        keywordsPerMarket: 100,
        competitors: 1,
      },
      { index: 1, markets: ['us'], keywordsPerMarket: 50, competitors: 1 },
    ],
    operatorHistory: 30,
    lightWorkspaces: 1,
    lightKeywords: 50,
    lightCompetitors: 1,
    lightHistory: () => 30,
    portfolio: false,
    poolPerMarket: 50,
    chartCountries: ['us'],
    chartGenres: 1,
  },
  M: {
    operatorApps: [
      {
        index: 0,
        markets: ['us', 'gb'],
        keywordsPerMarket: 500,
        competitors: 5,
      },
      {
        index: 1,
        markets: ['us', 'de'],
        keywordsPerMarket: 500,
        competitors: 5,
      },
    ],
    operatorHistory: OPERATOR_HISTORY_DAYS,
    lightWorkspaces: 9,
    lightKeywords: 100,
    lightCompetitors: 2,
    lightHistory: spreadHistory,
    portfolio: true,
    poolPerMarket: 600,
    chartCountries: ['us'],
    chartGenres: 5,
  },
  L: {
    operatorApps: [
      {
        index: 1,
        markets: ['us', 'gb', 'de'],
        keywordsPerMarket: 1000,
        competitors: 24,
      },
      { index: 0, markets: ['us'], keywordsPerMarket: 1000, competitors: 10 },
    ],
    operatorHistory: OPERATOR_HISTORY_DAYS,
    lightWorkspaces: 400,
    lightKeywords: 80,
    lightCompetitors: 3,
    lightHistory: spreadHistory,
    portfolio: true,
    poolPerMarket: 12_000,
    chartCountries: ['us', 'gb', 'de'],
    chartGenres: 5,
  },
};

const OPERATOR_STORES: Record<OperatorApp['index'], Store> = {
  0: Store.APP_STORE,
  1: Store.GOOGLE_PLAY,
};

const storeAt = (index: number): Store =>
  index % 2 === 0 ? Store.GOOGLE_PLAY : Store.APP_STORE;

function operatorWorkspace(size: BenchSize, spec: SizeSpec): WorkspaceShape {
  return {
    id: DEFAULT_WORKSPACE_ID,
    persona: 'operator',
    apps: spec.operatorApps.map((app) => ({
      key: `bench-${size}-op-a${app.index}`,
      store: OPERATOR_STORES[app.index],
      markets: app.markets,
      keywordsPerMarket: app.keywordsPerMarket,
      competitors: app.competitors,
      historyDays: spec.operatorHistory,
      pooled: false,
    })),
  };
}

function lightWorkspace(
  size: BenchSize,
  spec: SizeSpec,
  index: number,
): WorkspaceShape {
  return {
    id: `bench-${size}-w${index}`,
    persona: index === 0 ? 'typical' : null,
    apps: [
      {
        key: `bench-${size}-${index}-a0`,
        store: storeAt(index),
        markets: ['us'],
        keywordsPerMarket: spec.lightKeywords,
        competitors: spec.lightCompetitors,
        historyDays: spec.lightHistory(index),
        pooled: true,
      },
    ],
  };
}

function portfolioWorkspace(size: BenchSize): WorkspaceShape {
  return {
    id: `bench-${size}-portfolio`,
    persona: 'portfolio',
    apps: Array.from({ length: PORTFOLIO_APPS }, (_, index) => ({
      key: `bench-${size}-portfolio-a${index}`,
      store: storeAt(index),
      markets: PORTFOLIO_MARKETS[storeAt(index)],
      keywordsPerMarket: 100,
      competitors: 2,
      historyDays: OPERATOR_HISTORY_DAYS,
      pooled: false,
    })),
  };
}

export function shapeOf(size: BenchSize): DatasetShape {
  const spec = SIZE_SPECS[size];
  return {
    label: size,
    workspaces: [
      operatorWorkspace(size, spec),
      ...Array.from({ length: spec.lightWorkspaces }, (_, index) =>
        lightWorkspace(size, spec, index),
      ),
      ...(spec.portfolio ? [portfolioWorkspace(size)] : []),
    ],
    poolPerMarket: spec.poolPerMarket,
    chartCountries: spec.chartCountries,
    chartGenres: spec.chartGenres,
    globals: true,
  };
}

export function baseShape(): DatasetShape {
  const app = (index: number, store: Store, keywords: number): AppShape => ({
    key: `bench-base-0-a${index}`,
    store,
    markets: ['us'],
    keywordsPerMarket: keywords,
    competitors: 1,
    historyDays: 30,
    pooled: false,
  });
  return {
    label: 'base',
    workspaces: [
      {
        id: 'bench-base-w0',
        persona: null,
        apps: [app(0, Store.APP_STORE, 100), app(1, Store.GOOGLE_PLAY, 50)],
      },
    ],
    poolPerMarket: 0,
    chartCountries: [],
    chartGenres: 0,
    globals: false,
  };
}

export function parseBenchSize(raw: string | undefined): BenchSize {
  const size = raw ?? 'S';
  if (!(BENCH_SIZES as readonly string[]).includes(size)) {
    throw new Error(`BENCH_SIZE must be one of ${BENCH_SIZES.join(', ')}`);
  }
  return size as BenchSize;
}

export function parseStatsMode(raw: string | undefined): StatsMode {
  const mode = raw ?? 'stale';
  if (mode !== 'stale' && mode !== 'fresh') {
    throw new Error('BENCH_STATS must be stale or fresh');
  }
  return mode;
}
