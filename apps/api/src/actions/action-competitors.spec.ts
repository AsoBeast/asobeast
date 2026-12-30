import { TrackedKeywordItem } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActionCompetitor,
  COMPETITOR_CHANGE_WINDOW_DAYS,
  COMPETITOR_RANKING_WINDOW_DAYS,
  competitorContext,
  type CompetitorRankingDays,
  CompetitorRows,
  homeKeywordIds,
  loadCompetitorRows,
} from './action-competitors';
import { type ActionRankingDay, CONTEXT_WINDOW_DAYS } from './action-context';
import { askedOf, historyRowsOf } from '../rankings/check-histories.fixture';
import { detectCompetitorInvestigateOvertake } from './rules/competitor-investigate-overtake';
import {
  OVERTAKE_MIN_RELEVANCE,
  OVERTAKE_MIN_VOLUME,
  OVERTAKE_YOUR_POSITION_MAX,
} from './rules/overtake-keywords';
import {
  actionContext,
  contextApp,
  trackedKeyword,
} from './rules/rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');
const DAY_MS = 86_400_000;
const SEEDS = 40;
const APPS = 2;
const COMPETITORS = 4;
const KEYWORDS = 30;
const FIELDS = ['title', 'subtitle', 'summary', 'description', 'icon'];
const VOLUMES = [null, 10, 19, 20, 35, 60, 90];
const RELEVANCES = [null, 10, 40, 80];
const POSITIONS = [null, 1, 3, 6, 9, 14, 19, 20, 21, 26, 40, 80];
const CHECKED = [true, true, true, true, true, false];
const CHANGES_PER_COMPETITOR = [0, 0, 1, 2, 3];
const CHANGE_OFFSETS = Array.from(
  { length: COMPETITOR_CHANGE_WINDOW_DAYS },
  (_, day) => day,
);

const dayAt = (offset: number): Date =>
  new Date(Date.UTC(2026, 6, 30) - offset * DAY_MS);

const dayKey = (date: Date): string => date.toISOString().slice(0, 10);

interface RankingRow {
  appId: string;
  keywordId: string;
  date: Date;
  position: number | null;
}

interface ChangeRow {
  appId: string;
  field: string;
  after: string | null;
  capturedAt: Date;
  app: { name: string | null };
}

interface Workspace {
  live: Array<{
    app: { id: string; country: string; competitors: ActionCompetitor[] };
    tracked: TrackedKeywordItem[];
  }>;
  own: RankingRow[];
  theirs: RankingRow[];
  changes: ChangeRow[];
}

function randomOf(seed: number): <T>(values: readonly T[]) => T {
  let state = seed * 7919 + 17;
  return (values) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return values[Math.floor(state / 65_536) % values.length];
  };
}

function workspaceOf(seed: number): Workspace {
  const pick = randomOf(seed);
  const workspace: Workspace = { live: [], own: [], theirs: [], changes: [] };
  for (let appIndex = 0; appIndex < APPS; appIndex += 1) {
    const appId = `app_${appIndex}`;
    const competitors = Array.from({ length: COMPETITORS }, (_, index) => ({
      id: `${appId}_comp_${index}`,
      name: `Rival ${index}`,
    }));
    const tracked = Array.from({ length: KEYWORDS }, (_, index) =>
      trackedKeyword({
        keywordId: `kw_${pick([index, index, index + KEYWORDS])}`,
        text: `phrase ${index}`,
        country: pick(['us', 'us', 'us', 'de']),
        active: pick([true, true, true, false]),
        volume: pick(VOLUMES),
        relevance: pick(RELEVANCES),
      }),
    ).filter(
      (keyword, index, all) =>
        all.findIndex((other) => other.keywordId === keyword.keywordId) ===
        index,
    );
    workspace.live.push({
      app: { id: appId, country: 'us', competitors },
      tracked,
    });
    const changedOn = new Map<string, number>();
    for (const competitor of competitors) {
      const offsets = Array.from({ length: pick(CHANGES_PER_COMPETITOR) }, () =>
        pick(CHANGE_OFFSETS),
      );
      if (offsets.length > 0)
        changedOn.set(competitor.id, Math.max(...offsets));
      for (const offset of offsets) {
        workspace.changes.push({
          appId: competitor.id,
          field: pick(FIELDS),
          after: pick([null, 'Rival phrase 3', 'Rival phrase 7 phrase 12']),
          capturedAt: new Date(dayAt(offset).getTime() + 5 * 3_600_000),
          app: { name: competitor.name },
        });
      }
    }
    for (const keyword of tracked) {
      const level = pick(POSITIONS);
      for (let offset = 0; offset < CONTEXT_WINDOW_DAYS; offset += 1) {
        if (pick(CHECKED)) {
          workspace.own.push({
            appId,
            keywordId: keyword.keywordId,
            date: dayAt(offset),
            position: pick([level, level, level, level, pick(POSITIONS)]),
          });
        }
      }
      for (const competitor of competitors) {
        const changed = changedOn.get(competitor.id);
        const races = changed !== undefined && pick([true, true, false]);
        for (
          let offset = 0;
          offset < COMPETITOR_RANKING_WINDOW_DAYS;
          offset += 1
        ) {
          if (!pick(CHECKED)) continue;
          const position = !races
            ? pick(POSITIONS)
            : offset > changed
              ? pick([null, 30, 45, 60])
              : pick([1, 2]);
          workspace.theirs.push({
            appId: competitor.id,
            keywordId: keyword.keywordId,
            date: dayAt(offset),
            position,
          });
        }
      }
    }
  }
  workspace.changes.sort(
    (left, right) => left.capturedAt.getTime() - right.capturedAt.getTime(),
  );
  return workspace;
}

function ownByApp(workspace: Workspace): Map<string, RankingRow[]> {
  const byApp = new Map<string, RankingRow[]>();
  for (const row of workspace.own) {
    byApp.set(row.appId, [...(byApp.get(row.appId) ?? []), row]);
  }
  return byApp;
}

const newestFirst = (rows: readonly RankingRow[]): RankingRow[] =>
  [...rows].sort((left, right) => right.date.getTime() - left.date.getTime());

function prismaOver(workspace: Workspace) {
  return {
    $queryRaw: jest.fn((...call: unknown[]) =>
      Promise.resolve(historyRowsOf(newestFirst(workspace.theirs), call)),
    ),
    changeEvent: {
      findMany: jest.fn(() => Promise.resolve(workspace.changes)),
    },
    appSnapshot: { findMany: jest.fn(() => Promise.resolve([])) },
  };
}

function rankingDaysOf(rows: readonly RankingRow[]): CompetitorRankingDays {
  const byCompetitor = new Map<string, Map<string, ActionRankingDay[]>>();
  for (const { appId, keywordId, date, position } of newestFirst(
    rows,
  ).reverse()) {
    const keywords =
      byCompetitor.get(appId) ?? new Map<string, ActionRankingDay[]>();
    const checks = keywords.get(keywordId) ?? [];
    keywords.set(keywordId, [...checks, { date: dayKey(date), position }]);
    byCompetitor.set(appId, keywords);
  }
  return byCompetitor;
}

const checksIn = (rankingDays: CompetitorRankingDays): number =>
  [...rankingDays.values()]
    .flatMap((keywords) => [...keywords.values()])
    .reduce((total, checks) => total + checks.length, 0);

function overtakesWith(
  workspace: Workspace,
  rows: CompetitorRows,
): ReturnType<typeof detectCompetitorInvestigateOvertake> {
  const homeIds = homeKeywordIds(workspace.live);
  const apps = workspace.live.map(({ app, tracked }) =>
    contextApp({
      id: app.id,
      country: app.country,
      trackedKeywords: tracked,
      rankingDaysByKeyword: new Map(
        tracked.map((keyword) => [
          keyword.keywordId,
          workspace.own
            .filter(
              (row) =>
                row.appId === app.id && row.keywordId === keyword.keywordId,
            )
            .sort((left, right) => left.date.getTime() - right.date.getTime())
            .map((row) => ({ date: dayKey(row.date), position: row.position })),
        ]),
      ),
      ...competitorContext(
        app.competitors,
        homeIds.get(app.id) ?? new Set(),
        rows,
      ),
    }),
  );
  return detectCompetitorInvestigateOvertake(actionContext(apps), NOW);
}

describe('loadCompetitorRows', () => {
  it.each(Array.from({ length: SEEDS }, (_, seed) => seed))(
    'opens the overtakes the cross union of competitors and keywords opened (seed %i)',
    async (seed) => {
      const workspace = workspaceOf(seed);
      const prisma = prismaOver(workspace);
      const crossUnion: CompetitorRows = {
        changes: workspace.changes,
        rankingDays: rankingDaysOf(workspace.theirs),
        snapshots: [],
      };

      const pairs = await loadCompetitorRows(
        prisma as unknown as PrismaService,
        workspace.live,
        ownByApp(workspace),
        NOW,
      );

      expect(overtakesWith(workspace, pairs)).toEqual(
        overtakesWith(workspace, crossUnion),
      );
      expect(checksIn(pairs.rankingDays)).toBeLessThan(
        checksIn(crossUnion.rankingDays),
      );
    },
  );

  it('opens overtakes in the generated workspaces', () => {
    const opened = Array.from({ length: SEEDS }, (_, seed) => {
      const workspace = workspaceOf(seed);
      return overtakesWith(workspace, {
        changes: workspace.changes,
        rankingDays: rankingDaysOf(workspace.theirs),
        snapshots: [],
      }).length;
    });

    expect(opened.filter((count) => count > 0).length).toBeGreaterThan(
      SEEDS / 4,
    );
  });

  it('keeps a keyword ranked at the edge before the change and lower since', async () => {
    const own = (offset: number, position: number): RankingRow => ({
      appId: 'app_0',
      keywordId: 'kw_edge',
      date: dayAt(offset),
      position,
    });
    const theirs = (offset: number, position: number | null): RankingRow => ({
      appId: 'comp_0',
      keywordId: 'kw_edge',
      date: dayAt(offset),
      position,
    });
    const workspace: Workspace = {
      live: [
        {
          app: {
            id: 'app_0',
            country: 'us',
            competitors: [{ id: 'comp_0', name: 'Rival' }],
          },
          tracked: [
            trackedKeyword({
              keywordId: 'kw_edge',
              text: 'edge phrase',
              volume: OVERTAKE_MIN_VOLUME,
              relevance: OVERTAKE_MIN_RELEVANCE,
            }),
          ],
        },
      ],
      own: [
        own(5, OVERTAKE_YOUR_POSITION_MAX),
        own(4, OVERTAKE_YOUR_POSITION_MAX),
        own(3, 23),
        own(2, 24),
        own(1, 25),
      ],
      theirs: [
        theirs(5, null),
        theirs(4, 40),
        theirs(3, 6),
        theirs(2, 5),
        theirs(1, 4),
      ],
      changes: [
        {
          appId: 'comp_0',
          field: 'title',
          after: 'Rival edge phrase',
          capturedAt: new Date(dayAt(3).getTime() + 5 * 3_600_000),
          app: { name: 'Rival' },
        },
      ],
    };

    const rows = await loadCompetitorRows(
      prismaOver(workspace) as unknown as PrismaService,
      workspace.live,
      ownByApp(workspace),
      NOW,
    );

    expect(overtakesWith(workspace, rows)).toHaveLength(1);
    expect(rows.rankingDays).toEqual(rankingDaysOf(workspace.theirs));
  });

  it('reads one changed competitor after another', async () => {
    const workspace = workspaceOf(0);
    const prisma = prismaOver(workspace);
    let reading = 0;
    let mostAtOnce = 0;
    prisma.$queryRaw.mockImplementation(async (...call) => {
      reading += 1;
      mostAtOnce = Math.max(mostAtOnce, reading);
      await Promise.resolve();
      reading -= 1;
      return historyRowsOf(newestFirst(workspace.theirs), call);
    });

    await loadCompetitorRows(
      prisma as unknown as PrismaService,
      workspace.live,
      ownByApp(workspace),
      NOW,
    );

    const read = prisma.$queryRaw.mock.calls.map((call) => askedOf(call).appId);
    expect(read.length).toBeGreaterThan(1);
    expect(new Set(read).size).toBe(read.length);
    expect(mostAtOnce).toBe(1);
  });

  it('reads no competitor ranks when no competitor changed', async () => {
    const workspace = { ...workspaceOf(1), changes: [] };
    const prisma = prismaOver(workspace);

    const rows = await loadCompetitorRows(
      prisma as unknown as PrismaService,
      workspace.live,
      ownByApp(workspace),
      NOW,
    );

    expect(rows.rankingDays.size).toBe(0);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });
});
