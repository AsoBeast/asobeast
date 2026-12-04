import { KeywordInspection, KeywordInspectionResult } from '@asobeast/shared';
import { keywordWords, markWords } from '../keywords/keyword-breakdown-fields';
import { PrismaService } from '../prisma/prisma.service';
import { keptShortDescriptions } from '../rankings/play-short-descriptions';
import { toDateKey } from '../rankings/rankings.support';
import { COMPETITION_DEPTH } from './inspection-results';

export async function withShortDescriptions(
  prisma: PrismaService,
  inspection: KeywordInspection,
): Promise<KeywordInspection> {
  const { keyword, results, completedAt, requestedAt } = inspection;
  const kept = await keptShortDescriptions(
    prisma,
    inspection,
    results.slice(0, COMPETITION_DEPTH).map((result) => result.storeAppId),
    toDateKey(new Date(completedAt ?? requestedAt)),
  );
  const words = keywordWords(keyword);
  return {
    ...inspection,
    results: results.map((result): KeywordInspectionResult => {
      const line = kept.get(result.storeAppId);
      return line
        ? {
            ...result,
            shortDescription: line.text,
            shortDescriptionSegments: markWords(line.text, words),
            shortDescriptionSeenOn: line.seenOn,
          }
        : result;
    }),
  };
}
