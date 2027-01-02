import {
  CompetitorGapKeyword,
  CompetitorGaps,
  KeywordComparisonRow,
  TrackedKeywordItem,
} from '@asobeast/shared';
import type { LatestCheck } from '../keywords/latest-checks';
import { toDifficulty100, toVolume } from '../scoring/formulas';
import { computeOpportunity } from '../scoring/opportunity';

export type GapFacts = Pick<
  TrackedKeywordItem,
  'volume' | 'opportunity' | 'latestCheckedOn'
>;

export interface GapRow {
  row: KeywordComparisonRow;
  item: GapFacts;
}

const difficultyOf = ({ difficulty }: KeywordComparisonRow): number | null =>
  difficulty === null ? null : toDifficulty100(difficulty);

export function gapFacts(
  row: KeywordComparisonRow,
  ownChecks: ReadonlyMap<string, LatestCheck>,
): GapFacts {
  const volume = row.traffic === null ? null : toVolume(row.traffic);
  return {
    volume,
    opportunity: computeOpportunity(volume, difficultyOf(row)),
    latestCheckedOn: ownChecks.get(row.keywordId)?.day ?? null,
  };
}

export interface BestCompetitor {
  id: string;
  position: number;
}

export function bestCompetitor(
  row: KeywordComparisonRow,
  competitors: readonly { id: string }[],
): BestCompetitor | undefined {
  return competitors
    .map(({ id }) => ({ id, position: row.positions[id] ?? null }))
    .filter((entry): entry is BestCompetitor => entry.position !== null)
    .sort((a, b) => a.position - b.position)[0];
}

export function gapKeyword(
  row: KeywordComparisonRow,
  item: GapFacts,
  best: BestCompetitor | undefined,
  gap: number | null,
): CompetitorGapKeyword {
  return {
    keywordId: row.keywordId,
    text: row.text,
    volume: item.volume,
    difficulty: difficultyOf(row),
    opportunity: item.opportunity,
    yourPosition: row.you,
    bestCompetitorPosition: best?.position ?? null,
    bestCompetitorId: best?.id ?? null,
    gap,
  };
}

export function existingGapLists(
  rows: readonly GapRow[],
  competitors: readonly { id: string }[],
): CompetitorGaps {
  const theyRankYouDont: CompetitorGapKeyword[] = [];
  const youRankTheyDont: CompetitorGapKeyword[] = [];
  const outranked: CompetitorGapKeyword[] = [];

  for (const { row, item } of rows) {
    const best = bestCompetitor(row, competitors);

    if (row.you === null && best) {
      theyRankYouDont.push(gapKeyword(row, item, best, null));
    } else if (row.you !== null && !best) {
      youRankTheyDont.push(gapKeyword(row, item, best, null));
    } else if (row.you !== null && best && row.you > best.position) {
      outranked.push(gapKeyword(row, item, best, row.you - best.position));
    }
  }

  theyRankYouDont.sort((a, b) => (b.opportunity ?? 0) - (a.opportunity ?? 0));
  return { theyRankYouDont, youRankTheyDont, outranked };
}
