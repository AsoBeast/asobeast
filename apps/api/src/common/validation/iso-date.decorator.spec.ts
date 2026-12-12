import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CategoryRankHistoryQueryDto } from '../../category-ranks/dto/category-rank-history-query.dto';
import { AuditHistoryQueryDto } from '../../audit/dto/audit-history-query.dto';
import { RankingHistoryQueryDto } from '../../rankings/dto/ranking-history-query.dto';
import { RankingsCompareQueryDto } from '../../analytics/dto/rankings-compare-query.dto';
import { VisibilityCompareQueryDto } from '../../analytics/dto/visibility-compare-query.dto';
import { MarketHistoryQueryDto } from '../../analytics/dto/market-history-query.dto';
import { ActionTransitionDto } from '../../actions/dto/action-transition.dto';

const WINDOWS = [
  ['rankings compare', RankingsCompareQueryDto],
  ['visibility history', VisibilityCompareQueryDto],
  ['rank distribution history', MarketHistoryQueryDto],
  ['audit history', AuditHistoryQueryDto],
  ['category ranks', CategoryRankHistoryQueryDto],
  ['ranking history', RankingHistoryQueryDto],
] as const;

const UNREADABLE = [
  '2026-W40',
  '2026-274',
  '20261001',
  '2026-W40-3',
  '2026-010',
  '2026-001',
];

async function refused(
  dto: (typeof WINDOWS)[number][1],
  query: Record<string, string>,
): Promise<string[]> {
  const errors = await validate(plainToInstance(dto, query));
  return errors.map((error) => error.property);
}

describe('IsIsoDate', () => {
  describe.each(WINDOWS)('the %s window', (_route, dto) => {
    it.each(UNREADABLE)('refuses %s, which reads as no date', async (day) => {
      await expect(refused(dto, { from: day })).resolves.toContain('from');
      await expect(refused(dto, { to: day })).resolves.toContain('to');
    });

    it.each([
      '2026-10-01',
      '2026-10-01T00:00:00.000Z',
      '2026-10',
      '2026-12-20 12:00:00Z',
    ])('accepts %s', async (day) => {
      await expect(refused(dto, { from: day, to: day })).resolves.toEqual([]);
    });
  });

  it('refuses a snooze end that reads as no date', async () => {
    await expect(
      refused(ActionTransitionDto, {
        status: 'SNOOZED',
        snoozedUntil: '2026-W40',
      }),
    ).resolves.toEqual(['snoozedUntil']);
  });
});
