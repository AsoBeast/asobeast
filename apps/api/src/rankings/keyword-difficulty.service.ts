import { Injectable } from '@nestjs/common';
import { CURRENT_FORMULA_VERSIONS, KeywordDifficulty } from '@asobeast/shared';
import { TrackedKeywordAccess } from '../keywords/tracked-keyword.access';
import { PrismaService } from '../prisma/prisma.service';
import { entryDifficulty100 } from '../scoring/difficulty';
import {
  difficultySignals,
  difficultyTiers,
} from '../scoring/difficulty-tiers';
import { readStoredPage } from '../scoring/stored-page';
import { toDateKey } from './rankings.support';

@Injectable()
export class KeywordDifficultyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly trackedKeywords: TrackedKeywordAccess,
  ) {}

  async difficulty(keywordId: string): Promise<KeywordDifficulty> {
    const { text, store } = await this.trackedKeywords.require(keywordId);
    const metric = await this.prisma.keywordMetric.findFirst({
      where: { keywordId },
      orderBy: { date: 'desc' },
      select: { date: true, stats: true, formulaVersion: true },
    });
    const stored = readStoredPage(metric?.stats);
    if (!metric || !stored) {
      return { keywordId, text, tiers: [], signals: [], scoredOn: null };
    }

    const page = { ...stored, store, keywordText: text };
    const entry = entryDifficulty100(page);
    return {
      keywordId,
      text,
      tiers: difficultyTiers(page),
      signals: difficultySignals(page),
      ...(entry === null ? {} : { entryDifficulty100: entry }),
      scoredOn: toDateKey(metric.date),
      ...(metric.formulaVersion === CURRENT_FORMULA_VERSIONS[store]
        ? {}
        : { scoreOutdated: true }),
    };
  }
}
