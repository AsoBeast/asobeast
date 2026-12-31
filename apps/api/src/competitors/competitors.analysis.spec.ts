import {
  addUtcDays,
  KeywordComparison,
  THREAT_WINDOW_DAYS,
  utcDayOf,
} from '@asobeast/shared';
import { AppCaptureService } from '../apps/app-capture.service';
import { QuotaService } from '../auth/quota.service';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { askedDays } from '../rankings/day-checks.fixture';
import { CompetitorsService } from './competitors.service';
import { gapEntry, PRIMARY, RIVAL } from './competitor-gaps.fixture';

const CHECKED_ON = '2026-11-03';

const appRow = (id: string, delistedAt: Date | null = null) => ({
  id,
  name: id,
  delistedAt,
  snapshots: [],
});

const build = (
  delistedAt: Date | null,
  you: number | null = null,
  unchecked: string[] = [],
  difficulty: number | null = null,
) => {
  const entry = gapEntry({
    you,
    positions: { [RIVAL]: 5 },
    unchecked,
    difficulty,
  });
  const comparison: KeywordComparison = {
    competitors: [{ id: RIVAL, name: RIVAL }],
    rows: [entry.row],
  };
  const client = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    $executeRaw: jest.fn().mockResolvedValue(0),
  };
  const prisma = {
    app: {
      findFirst: jest.fn().mockResolvedValue(appRow(PRIMARY)),
      findMany: jest.fn().mockResolvedValue([appRow(RIVAL, delistedAt)]),
    },
    ...client,
    withTransaction: (run: (tx: typeof client) => unknown) => run(client),
  };
  const keywords = {
    checkedComparison: jest.fn().mockResolvedValue({
      comparison,
      ownChecks: new Map([
        [entry.row.keywordId, { day: CHECKED_ON, position: you }],
      ]),
    }),
  };
  const service = new CompetitorsService(
    prisma as unknown as PrismaService,
    keywords as unknown as KeywordsService,
    {} as AppCaptureService,
    {} as QuotaService,
  );
  return { comparison, prisma, service };
};

describe('CompetitorsService.analysis', () => {
  it('reads the checks since the day before the threat window', async () => {
    const { prisma, service } = build(null, 7);

    await service.analysis(PRIMARY);

    const today = utcDayOf(new Date());
    const asked = askedDays(prisma.$queryRaw);
    const [competitors] = prisma.app.findMany.mock.calls[0] as [
      { select: { delistedAt?: boolean } },
    ];
    expect(asked.map(({ appIds }) => appIds)).toEqual([[PRIMARY, RIVAL]]);
    expect(asked[0].days[0]).toBe(addUtcDays(today, 1));
    expect(asked[0].days.at(-1)).toBe(
      addUtcDays(today, -(THREAT_WINDOW_DAYS + 1)),
    );
    expect(competitors.select.delistedAt).toBe(true);
  });

  it('reads no checks for a keyword the app is outside the top 30 on', async () => {
    const { prisma, service } = build(null, 31);

    await service.analysis(PRIMARY);

    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('reads no checks of a delisted competitor', async () => {
    const { prisma, service } = build(new Date('2026-10-01'), 7);

    await service.analysis(PRIMARY);

    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('answers the gap lists beside the older ones', async () => {
    const { service } = build(null);

    const { gaps } = await service.analysis(PRIMARY);

    expect(gaps.theyRankYouDont).toHaveLength(1);
    expect(gaps.keywordGaps).toHaveLength(1);
    expect(gaps.winnable).toEqual([]);
    expect(gaps.threats).toEqual([]);
    expect(gaps.lead).toEqual([]);
    expect(gaps.coverage).toEqual({
      competitors: 1,
      delisted: 0,
      markets: [{ country: 'us', keywords: 1, compared: 1 }],
    });
  });

  it('scores a gap from the comparison and dates it by the own check', async () => {
    const { service } = build(null, null, [], 4);

    const { gaps } = await service.analysis(PRIMARY);

    expect(gaps.keywordGaps).toEqual([
      expect.objectContaining({
        volume: 50,
        difficulty: 40,
        opportunity: 60,
        lastCheckedOn: CHECKED_ON,
      }),
    ]);
  });

  it('counts a delisted competitor apart and judges nothing against it', async () => {
    const { service } = build(new Date('2026-10-01'));

    const { gaps } = await service.analysis(PRIMARY);

    expect(gaps.theyRankYouDont).toHaveLength(1);
    expect(gaps.keywordGaps).toEqual([]);
    expect(gaps.coverage).toMatchObject({ competitors: 0, delisted: 1 });
  });

  it.each([
    ['nobody missed a check', [], [true, true]],
    ['a competitor was never checked', [RIVAL], [true, false]],
    ['the app was never checked', [PRIMARY], [false, true]],
  ])('says who was checked when %s', async (_, unchecked, checked) => {
    const { service } = build(null, null, unchecked);

    const { positionMap } = await service.analysis(PRIMARY);

    expect(positionMap.map((point) => point.checked)).toEqual(checked);
  });

  it('counts an app as checked once one keyword has a check', async () => {
    const { comparison, service } = build(null, null, [RIVAL]);
    comparison.rows.push({ ...comparison.rows[0], unchecked: [] });

    const { positionMap } = await service.analysis(PRIMARY);

    expect(positionMap.map((point) => point.checked)).toEqual([true, true]);
  });
});
