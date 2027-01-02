import {
  PortfolioHistory,
  PortfolioHistoryDays,
  Store,
} from '@asobeast/shared';
import type { ScoreHistory } from '../keywords/score-histories';
import type { DayChecks } from '../rankings/day-checks';
import type { KeywordWindow, TrackedRow } from './analytics.support';
import { addDays, DAY_MS } from './days';
import { type ChartedList, PortfolioCharts } from './portfolio-charts';
import {
  emptyHistory,
  HistoryMember,
  ListingChangeStamp,
  newestReference,
  portfolioHistory,
} from './portfolio-history';

export interface HistoryWindow extends KeywordWindow {
  appId: string;
  store: Store;
}

const listOf = (
  member: HistoryMember,
  days: PortfolioHistoryDays,
): ChartedList => ({
  appId: member.appId,
  keywordIds: member.rows.map(({ keywordId }) => keywordId),
  scores: new Map(member.rows.map(scoresOf)),
  from: addDays(member.referenceDate, -2 * days),
  to: member.referenceDate,
});

const scoresOf = ({
  keywordId,
  keyword: { metrics },
}: TrackedRow): [string, ScoreHistory] => [
  keywordId,
  {
    days: metrics.map(({ date }) => date.getTime() / DAY_MS),
    traffic: metrics.map(({ traffic }) => traffic),
    difficulty: metrics.map(({ difficulty }) => difficulty),
  },
];

const checksOf = (member: HistoryMember): DayChecks[] =>
  member.rows
    .flatMap((row) => row.keyword.rankings.map(({ date }) => date.getTime()))
    .filter((time, index, times) => times.indexOf(time) === index)
    .map((time) => {
      const checked = member.rows.flatMap((row) =>
        row.keyword.rankings
          .filter(({ date }) => date.getTime() === time)
          .map(({ position }) => ({
            keywordId: row.keywordId,
            position,
          })),
      );
      return {
        appId: member.appId,
        date: new Date(time),
        keywordIds: checked.map(({ keywordId }) => keywordId),
        positions: checked.map(({ position }) => position),
      };
    });

export function wholeHistory(
  windows: readonly HistoryWindow[],
  days: PortfolioHistoryDays,
  stamps: readonly ListingChangeStamp[] = [],
): PortfolioHistory {
  const members = windows.flatMap(({ referenceDate, ...window }) =>
    referenceDate ? [{ ...window, referenceDate }] : [],
  );
  if (members.length === 0) return emptyHistory(days);
  const charts = new PortfolioCharts(
    members.map((member) => listOf(member, days)),
    newestReference(members),
    days,
  );
  charts.add(members.flatMap(checksOf));
  return portfolioHistory(members, charts, days, stamps);
}
