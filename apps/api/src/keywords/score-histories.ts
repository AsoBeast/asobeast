import { DAY_MS, type Metric, toDateKey } from '../analytics/days';
import type { PrismaService } from '../prisma/prisma.service';

export interface ScoreHistory {
  days: readonly number[];
  traffic: readonly (number | null)[];
  difficulty: readonly (number | null)[];
}

interface HistoryRow {
  keywordId: string;
  scores: ScoreHistory;
}

interface ScoreWindow {
  from: Date;
  to: Date;
}

export async function scoreHistories(
  prisma: PrismaService,
  keywordIds: readonly string[],
  { from, to }: ScoreWindow,
): Promise<Map<string, ScoreHistory>> {
  if (keywordIds.length === 0) return new Map();
  const rows = await prisma.$queryRaw<HistoryRow[]>`
    SELECT k.id AS "keywordId", kept.scores
    FROM unnest(${[...new Set(keywordIds)]}::text[]) AS k(id)
    CROSS JOIN LATERAL (
      SELECT json_build_object(
        'days', array_agg(date - DATE '1970-01-01' ORDER BY date DESC),
        'traffic', array_agg(traffic ORDER BY date DESC),
        'difficulty', array_agg(difficulty ORDER BY date DESC)
      ) AS scores
      FROM "KeywordMetric"
      WHERE "keywordId" = k.id
        AND date <= ${toDateKey(to)}::date
        AND date >= coalesce((
          SELECT max(opening.date)
          FROM "KeywordMetric" opening
          WHERE opening."keywordId" = k.id
            AND opening.date <= ${toDateKey(from)}::date
        ), '-infinity')
      HAVING count(*) > 0
    ) AS kept`;
  return new Map(rows.map(({ keywordId, scores }) => [keywordId, scores]));
}

const scoreIndexOn = ({ days }: ScoreHistory, date: Date): number => {
  const asked = date.getTime() / DAY_MS;
  return days.findIndex((day) => day <= asked);
};

export const trafficOn = (
  scores: ScoreHistory | undefined,
  date: Date,
): number | null =>
  scores ? (scores.traffic[scoreIndexOn(scores, date)] ?? null) : null;

export const scoresOn = (
  scores: ScoreHistory | undefined,
  dates: readonly Date[],
): Metric[] => {
  if (!scores) return [];
  const { days, traffic, difficulty } = scores;
  return [...new Set(dates.map((date) => scoreIndexOn(scores, date)))]
    .filter((index) => index >= 0)
    .sort((a, b) => a - b)
    .map((index) => ({
      date: new Date(days[index] * DAY_MS),
      traffic: traffic[index],
      difficulty: difficulty[index],
    }));
};
