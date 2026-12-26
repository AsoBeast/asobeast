import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  CURRENT_FORMULA_VERSIONS,
  ESTIMATES_CHECK_RULE,
  normalizeText,
  toVolume,
} from '@asobeast/shared';
import { App } from '@prisma/client';
import { toDateKey } from '../src/analytics/days';
import { CrossTenantAccess } from '../src/common/tenancy/cross-tenant-access';
import { TenancyCoreModule } from '../src/common/tenancy/tenancy-core.module';
import { WorkspaceContext } from '../src/common/tenancy/workspace-context';
import { envConfigModule } from '../src/config/env-config.module';
import { trackedKeywordClasses } from '../src/keywords/keyword-classes';
import { NewestMetric, newestMetrics } from '../src/keywords/newest-metrics';
import { PrismaModule } from '../src/prisma/prisma.module';
import { PrismaService } from '../src/prisma/prisma.service';
import {
  AppStoreApp,
  appStoreMonths,
  AppStoreVerdict,
  CheckedKeyword,
  CheckedMarket,
  checkScope,
  completeMonths,
  judgeAppStore,
  judgePlay,
  lastDayOf,
  PlayApp,
  playPairs,
  PlayVerdict,
} from '../src/scoring/estimates-check';
import {
  finalThrough,
  PLAY_ALL_MARKETS,
} from '../src/store-connect/store-funnel';

@Module({ imports: [envConfigModule(), TenancyCoreModule, PrismaModule] })
class EstimatesCheckModule {}

interface CheckWindow {
  months: string[];
  from: Date;
  to: Date;
}

interface Readings {
  play: PlayApp[];
  appStore: AppStoreApp[];
}

const startOf = (day: string): Date => new Date(`${day}T00:00:00.000Z`);

function windowOf(store: App['store'], now: Date): CheckWindow | null {
  const months = completeMonths(
    ESTIMATES_CHECK_RULE.firstMonth,
    finalThrough(now, store),
  );
  if (months.length === 0) return null;
  return {
    months,
    from: startOf(`${months[0]}-01`),
    to: startOf(lastDayOf(months[months.length - 1])),
  };
}

function volumeOf(
  metric: NewestMetric | undefined,
  store: App['store'],
): number | null {
  const current = metric?.formulaVersion === CURRENT_FORMULA_VERSIONS[store];
  return current && metric.traffic !== null ? toVolume(metric.traffic) : null;
}

async function trackedKeywords(
  prisma: PrismaService,
  app: App,
  { from, to }: CheckWindow,
): Promise<CheckedKeyword[]> {
  const tracked = await prisma.trackedKeyword.findMany({
    where: { appId: app.id },
    select: {
      keywordId: true,
      keyword: { select: { text: true, country: true } },
    },
  });
  const keywordIds = tracked.map(({ keywordId }) => keywordId);
  const [rankings, metrics, classes] = await Promise.all([
    prisma.keywordRanking.findMany({
      where: {
        appId: app.id,
        keywordId: { in: keywordIds },
        date: { gte: from, lte: to },
      },
      select: { keywordId: true, date: true, position: true },
    }),
    newestMetrics(prisma, keywordIds),
    trackedKeywordClasses(prisma, app, undefined),
  ]);
  const positions = new Map<string, Map<string, number | null>>();
  for (const { keywordId, date, position } of rankings) {
    const days = positions.get(keywordId) ?? new Map<string, number | null>();
    positions.set(keywordId, days.set(toDateKey(date), position));
  }
  const markets = new Map<string, CheckedMarket[]>();
  for (const { keywordId, keyword } of tracked) {
    const term = normalizeText(keyword.text);
    markets.set(term, [
      ...(markets.get(term) ?? []),
      {
        country: keyword.country,
        volume: volumeOf(metrics.get(keywordId), app.store),
        keywordClass: classes.get(keywordId),
        positions: positions.get(keywordId) ?? new Map(),
      },
    ]);
  }
  return [...markets].map(([term, inMarkets]) => ({
    term,
    markets: inMarkets,
  }));
}

async function playApp(
  prisma: PrismaService,
  app: App,
  window: CheckWindow,
): Promise<PlayApp> {
  const range = { gte: window.from, lte: window.to };
  const [keywords, installRows, termRows] = await Promise.all([
    trackedKeywords(prisma, app, window),
    prisma.storeFunnelDay.findMany({
      where: {
        appId: app.id,
        date: range,
        territory: { not: PLAY_ALL_MARKETS },
      },
      select: { country: true, gets: true },
    }),
    prisma.storeFunnelSearchTerm.findMany({
      where: { appId: app.id, month: range },
      select: { month: true, normalized: true, acquisitions: true },
    }),
  ]);
  const installs = new Map<string, number>();
  for (const { country, gets } of installRows) {
    if (country) installs.set(country, (installs.get(country) ?? 0) + gets);
  }
  const terms = new Map<string, Map<string, number>>();
  for (const { month, normalized, acquisitions } of termRows) {
    const key = toDateKey(month).slice(0, 7);
    const named = terms.get(key) ?? new Map<string, number>();
    terms.set(
      key,
      named.set(normalized, (named.get(normalized) ?? 0) + acquisitions),
    );
  }
  return { storeAppId: app.storeAppId, installs, terms, keywords };
}

async function appStoreApp(
  prisma: PrismaService,
  app: App,
  window: CheckWindow,
): Promise<AppStoreApp> {
  const range = { gte: window.from, lte: window.to };
  const [keywords, reported, searchRows] = await Promise.all([
    trackedKeywords(prisma, app, window),
    prisma.storeFunnelDay.groupBy({
      by: ['date'],
      where: { appId: app.id, date: range },
    }),
    prisma.storeFunnelDay.findMany({
      where: { appId: app.id, date: range, sourceType: 'search' },
      select: { date: true, country: true, gets: true },
    }),
  ]);
  return {
    storeAppId: app.storeAppId,
    keywords,
    reportedDays: reported.map(({ date }) => toDateKey(date)),
    rows: searchRows.flatMap(({ date, country, gets }) =>
      country ? [{ date: toDateKey(date), country, gets }] : [],
    ),
  };
}

async function workspaceReadings(
  prisma: PrismaService,
  workspaceId: string,
  now: Date,
): Promise<Readings> {
  const readings: Readings = { play: [], appStore: [] };
  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    select: { id: true },
  });
  if (!workspace) {
    throw new Error(`the workspace ${workspaceId} does not exist`);
  }
  const apps = await prisma.app.findMany({
    where: { isCompetitor: false, storeFunnelDays: { some: {} } },
  });
  for (const app of apps) {
    const window = windowOf(app.store, now);
    if (!window) continue;
    if (app.store === 'GOOGLE_PLAY') {
      readings.play.push(await playApp(prisma, app, window));
    } else {
      readings.appStore.push(await appStoreApp(prisma, app, window));
    }
  }
  return readings;
}

const shown = (verdict: PlayVerdict | AppStoreVerdict) =>
  Object.fromEntries(
    Object.entries(verdict).map(
      ([name, value]: [string, string | number | null]) => [
        name,
        typeof value === 'number' ? Number(value.toFixed(3)) : value,
      ],
    ),
  );

async function main(): Promise<void> {
  const scope = checkScope(process.argv.slice(2));
  const context = await NestFactory.createApplicationContext(
    EstimatesCheckModule,
    { logger: ['warn', 'error'] },
  );
  try {
    const prisma = context.get(PrismaService);
    const ids = scope.all
      ? await context
          .get(CrossTenantAccess)
          .becauseThisWorkIsNotOwnedByOneWorkspace(
            'the estimates check was asked to read every workspace',
            async () =>
              (await prisma.workspace.findMany({ select: { id: true } })).map(
                ({ id }) => id,
              ),
          )
      : scope.workspaceIds;
    const now = new Date();
    const read: Readings = { play: [], appStore: [] };
    for (const id of ids) {
      const readings = await context
        .get(WorkspaceContext)
        .run(id, () => workspaceReadings(prisma, id, now));
      read.play.push(...readings.play);
      read.appStore.push(...readings.appStore);
    }
    const appStoreWindow = windowOf('APP_STORE', now);
    console.table({
      GOOGLE_PLAY: shown(judgePlay(playPairs(read.play))),
      APP_STORE: shown(
        judgeAppStore(
          appStoreMonths(read.appStore, appStoreWindow?.months ?? []),
        ),
      ),
    });
  } finally {
    await context.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
