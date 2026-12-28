import { Store } from '@prisma/client';
import {
  type AppSummary,
  CompetitorsSinceYesterday,
  type TrackedKeywordItem,
  FIRST_RUN_HISTORY_DAYS,
  type AppRunStatus,
  type FirstRunStatus,
  type KeywordComparison,
  type RankingSeries,
  type VisibilityHistory,
  type WorkspaceRunStatus,
} from '@asobeast/shared';
import { addDays } from '../src/analytics/days';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import {
  startStatementLimitStack,
  StatementLimitStack,
} from './helpers/statement-limit';

const STATEMENT_LIMIT_MS = 1_000;
const KEYWORDS = 1_000;
const DAYS = 60;
const CHART_DAYS = 31;
const RIVALS = 5;
const PAUSED_FOR_DAYS = 30;
const DORMANT_FOR_DAYS = 100;
const QUIET_FOR_DAYS = 20;
const SMALL_KEYWORDS = 20;
const SMALL_DAYS = 30;
const OTHER_WORKSPACE_ID = 'ws_stale_statistics';
const STALE_TABLES = ['KeywordRanking', 'KeywordMetric', 'TrackedKeyword'];

describe('Reads under stale statistics (e2e)', () => {
  let stack: StatementLimitStack;
  let paused: string;
  let newcomer: string;

  const seedApp = async (
    storeAppId: string,
    workspaceId = DEFAULT_WORKSPACE_ID,
    primaryAppId?: string,
  ) =>
    (
      await stack.prisma.app.create({
        data: {
          workspaceId,
          store: Store.APP_STORE,
          storeAppId,
          country: 'us',
          name: storeAppId,
          isCompetitor: primaryAppId !== undefined,
          primaryAppId,
        },
        select: { id: true },
      })
    ).id;

  const seedKeywords = (prefix: string, count: number) =>
    stack.prisma.$executeRaw`
      INSERT INTO "Keyword" ("id", "text", "store", "country")
      SELECT ${prefix} || k, ${prefix} || ' phrase ' || k, 'APP_STORE', 'us'
      FROM generate_series(1, ${count}::int) k`;

  const seedTracked = (appId: string, prefix: string, count: number) =>
    stack.prisma.$executeRaw`
      INSERT INTO "TrackedKeyword" ("appId", "keywordId", "source")
      SELECT ${appId}, ${prefix} || k, 'MANUAL'
      FROM generate_series(1, ${count}::int) k`;

  const seedMetrics = (prefix: string, count: number, days: number) =>
    stack.prisma.$executeRaw`
      INSERT INTO "KeywordMetric" ("keywordId", "date", "traffic")
      SELECT ${prefix} || k, (now() AT TIME ZONE 'UTC')::date - d, 40
      FROM generate_series(1, ${count}::int) k,
           generate_series(0, ${days - 1}::int) d`;

  const seedRankings = (
    appId: string,
    workspaceId: string,
    prefix: string,
    count: number,
    days: number,
    stoppedDaysAgo = 0,
  ) =>
    stack.prisma.$executeRaw`
      INSERT INTO "KeywordRanking"
        ("appId", "workspaceId", "keywordId", "date", "position", "createdAt")
      SELECT ${appId}, ${workspaceId}, ${prefix} || k, day,
             1 + (k + d) % 40, day
      FROM generate_series(1, ${count}::int) k,
           generate_series(0, ${days - 1}::int) d,
           LATERAL (
             SELECT (now() AT TIME ZONE 'UTC')::date - d - ${stoppedDaysAgo}::int
               AS day
           ) days`;

  const describeSmallTable = async () => {
    const { prisma } = stack;
    await prisma.workspace.upsert({
      where: { id: OTHER_WORKSPACE_ID },
      update: {},
      create: { id: OTHER_WORKSPACE_ID, name: 'Other' },
    });
    const small = await seedApp('small', OTHER_WORKSPACE_ID);
    await seedKeywords('small-', SMALL_KEYWORDS);
    await seedTracked(small, 'small-', SMALL_KEYWORDS);
    await seedMetrics('small-', SMALL_KEYWORDS, SMALL_DAYS);
    await seedRankings(
      small,
      OTHER_WORKSPACE_ID,
      'small-',
      SMALL_KEYWORDS,
      SMALL_DAYS,
    );
    for (const table of STALE_TABLES) {
      await prisma.$executeRawUnsafe(`ANALYZE "${table}"`);
      await prisma.$executeRawUnsafe(
        `ALTER TABLE "${table}" SET (autovacuum_enabled = false)`,
      );
    }
  };

  const read = async <T>(path: string): Promise<T> =>
    (await stack.agent.get(path).expect(200)).body as T;

  beforeAll(async () => {
    stack = await startStatementLimitStack(STATEMENT_LIMIT_MS);
    const { prisma, appId } = stack;
    await prisma.trackedKeyword.deleteMany();
    await describeSmallTable();
    await seedKeywords('kw-', KEYWORDS);
    await seedTracked(appId, 'kw-', KEYWORDS);
    await seedMetrics('kw-', KEYWORDS, DAYS);
    const rivals: string[] = [];
    for (let rival = 1; rival <= RIVALS; rival += 1) {
      rivals.push(await seedApp(`rival-${rival}`, DEFAULT_WORKSPACE_ID, appId));
    }
    for (const id of [appId, ...rivals]) {
      await seedRankings(id, DEFAULT_WORKSPACE_ID, 'kw-', KEYWORDS, DAYS);
    }
    newcomer = await seedApp('newcomer', DEFAULT_WORKSPACE_ID, appId);
    await seedRankings(newcomer, DEFAULT_WORKSPACE_ID, 'kw-', KEYWORDS, 1);
    paused = await seedApp('paused', DEFAULT_WORKSPACE_ID, appId);
    await seedRankings(paused, DEFAULT_WORKSPACE_ID, 'kw-', KEYWORDS, DAYS);
    const newest = await prisma.keywordRanking.findFirstOrThrow({
      where: { appId: paused },
      orderBy: { date: 'desc' },
      select: { date: true },
    });
    await prisma.keywordRanking.deleteMany({
      where: {
        appId: paused,
        date: { gt: addDays(newest.date, -PAUSED_FOR_DAYS) },
      },
    });
  }, 120_000);

  afterAll(async () => {
    for (const table of STALE_TABLES) {
      await stack.prisma.$executeRawUnsafe(
        `ALTER TABLE "${table}" RESET (autovacuum_enabled)`,
      );
      await stack.prisma.$executeRawUnsafe(`ANALYZE "${table}"`);
    }
    await stack.close();
  });

  it('answers the workspace run status', async () => {
    const status = await read<WorkspaceRunStatus>('/jobs/run-status');

    expect(status).toMatchObject({ tracked: KEYWORDS, captured: KEYWORDS });
  });

  it('answers the run status of an app', async () => {
    const status = await read<AppRunStatus>(`/apps/${stack.appId}/run-status`);

    expect(
      status.stages.find(({ stage }) => stage === 'keywords'),
    ).toMatchObject({ ready: KEYWORDS, total: KEYWORDS });
  });

  it('answers the first run progress', async () => {
    const status = await read<FirstRunStatus>(`/apps/${stack.appId}/first-run`);
    const readyOf = (name: string) =>
      status.stages.find(({ stage }) => stage === name)?.ready;

    expect(readyOf('rankings')).toBe(KEYWORDS);
    expect(readyOf('scores')).toBe(KEYWORDS);
    expect(readyOf('history')).toBe(FIRST_RUN_HISTORY_DAYS);
  });

  it('answers what competitors did since yesterday', async () => {
    const answer = await read<CompetitorsSinceYesterday>(
      `/apps/${stack.appId}/competitors/since-yesterday`,
    );

    expect(answer.appId).toBe(stack.appId);
  });

  it('answers the keyword comparison of an app with a paused competitor', async () => {
    const comparison = await read<KeywordComparison>(
      `/apps/${stack.appId}/keywords/compare`,
    );

    expect(comparison.rows).toHaveLength(KEYWORDS);
    for (const { keywordId, you, positions, unchecked } of comparison.rows) {
      const keyword = Number(keywordId.replace('kw-', ''));
      expect(you).toBe(1 + (keyword % 40));
      expect(positions[paused]).toBe(1 + ((keyword + PAUSED_FOR_DAYS) % 40));
      expect(unchecked).toEqual([]);
    }
  });

  it('answers the comparison of a quiet keyword a new competitor never had', async () => {
    const { prisma, appId } = stack;
    const checked = await prisma.app.findMany({
      where: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        id: { not: newcomer },
        OR: [{ id: appId }, { primaryAppId: appId }],
      },
      select: { id: true },
    });
    await seedKeywords('quiet-', 1);
    await seedTracked(appId, 'quiet-', 1);
    for (const { id } of checked) {
      await seedRankings(
        id,
        DEFAULT_WORKSPACE_ID,
        'quiet-',
        1,
        DAYS,
        QUIET_FOR_DAYS,
      );
    }

    const comparison = await read<KeywordComparison>(
      `/apps/${appId}/keywords/compare`,
    );
    await prisma.keyword.delete({ where: { id: 'quiet-1' } });

    expect(comparison.rows).toHaveLength(KEYWORDS + 1);
    const quiet = comparison.rows.find(
      ({ keywordId }) => keywordId === 'quiet-1',
    );
    expect(quiet?.you).toBe(2);
    expect(quiet?.positions[paused]).toBe(2);
    expect(quiet?.unchecked).toEqual([newcomer]);
  });

  it('answers the Keywords page of an app', async () => {
    const items = await read<TrackedKeywordItem[]>(
      `/apps/${stack.appId}/keywords`,
    );

    expect(items).toHaveLength(KEYWORDS);
    for (const { keywordId, latestPosition, recentPositions } of items) {
      expect(latestPosition).toBe(
        1 + (Number(keywordId.replace('kw-', '')) % 40),
      );
      expect(recentPositions?.length).toBeGreaterThan(0);
    }
  });

  it('answers the Keywords page of an app whose checks stopped long ago', async () => {
    const dormant = await seedApp('dormant');
    await seedTracked(dormant, 'kw-', KEYWORDS);
    await seedRankings(
      dormant,
      DEFAULT_WORKSPACE_ID,
      'kw-',
      KEYWORDS,
      DAYS,
      DORMANT_FOR_DAYS,
    );
    const { date: stoppedOn } =
      await stack.prisma.keywordRanking.findFirstOrThrow({
        where: { appId: dormant },
        orderBy: { date: 'desc' },
        select: { date: true },
      });

    const items = await read<TrackedKeywordItem[]>(`/apps/${dormant}/keywords`);

    expect(items).toHaveLength(KEYWORDS);
    for (const { keywordId, latestPosition, latestCheckedOn } of items) {
      expect(latestCheckedOn).toBe(stoppedOn.toISOString().slice(0, 10));
      expect(latestPosition).toBe(
        1 + (Number(keywordId.replace('kw-', '')) % 40),
      );
    }
  });

  it('answers the visibility of an app', async () => {
    const { points } = await read<VisibilityHistory>(
      `/apps/${stack.appId}/visibility-history`,
    );

    expect(points).toHaveLength(CHART_DAYS);
  });

  it('answers the share of voice of an app on every day of the chart', async () => {
    const { shareOfVoice } = await read<VisibilityHistory>(
      `/apps/${stack.appId}/visibility-history?compare=competitors`,
    );

    expect(shareOfVoice).toHaveLength(CHART_DAYS);
    expect(shareOfVoice?.at(-1)).toMatchObject({
      share: 14.3,
      competitors: RIVALS + 1,
    });
    expect(shareOfVoice?.at(-2)).toMatchObject({
      share: 16.7,
      competitors: RIVALS,
    });
  });

  it('answers the share of voice of the app summary', async () => {
    const { shareOfVoice } = await read<AppSummary>(
      `/apps/${stack.appId}/summary`,
    );

    expect(shareOfVoice).toEqual({
      current: 14.3,
      delta7d: -2.4,
      competitors: RIVALS + 1,
    });
  });

  it('answers the ranking history of an app', async () => {
    const { series } = await read<RankingSeries>(
      `/apps/${stack.appId}/rankings`,
    );

    expect(series).toHaveLength(KEYWORDS);
    for (const { points } of series) {
      expect(points).toHaveLength(CHART_DAYS);
    }
  });
});
