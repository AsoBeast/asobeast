import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { KeywordTarget } from './daily-targets.service';

export interface TrackedFor {
  keywordId: string;
  appId: string;
  competitorIds: readonly string[];
}

const pairKey = (appId: string, keywordId: string): string =>
  `${appId}~${keywordId}`;

export function coveredKeywordIds(
  tracked: readonly TrackedFor[],
  checked: ReadonlyArray<{ appId: string; keywordId: string }>,
): Set<string> {
  const checkedPairs = new Set(
    checked.map((row) => pairKey(row.appId, row.keywordId)),
  );
  const coverage = new Map<string, boolean>();
  for (const { keywordId, appId, competitorIds } of tracked) {
    const covered = [appId, ...competitorIds].every((id) =>
      checkedPairs.has(pairKey(id, keywordId)),
    );
    coverage.set(keywordId, (coverage.get(keywordId) ?? true) && covered);
  }
  return new Set(
    [...coverage].filter(([, covered]) => covered).map(([id]) => id),
  );
}

@Injectable()
export class CheckedToday {
  constructor(private readonly prisma: PrismaService) {}

  async uncheckedOf(
    keywords: KeywordTarget[],
    date: Date,
  ): Promise<KeywordTarget[]> {
    if (keywords.length === 0) return keywords;
    const covered = await this.coveredOf(
      keywords.map((keyword) => keyword.keywordId),
      date,
    );
    return keywords.filter((keyword) => !covered.has(keyword.keywordId));
  }

  async allChecked(date: Date): Promise<boolean> {
    const tracked = await this.prisma.trackedKeyword.findMany({
      where: { active: true },
      select: { keywordId: true },
      distinct: ['keywordId'],
    });
    if (tracked.length === 0) return false;
    const covered = await this.coveredOf(
      tracked.map(({ keywordId }) => keywordId),
      date,
    );
    return tracked.every(({ keywordId }) => covered.has(keywordId));
  }

  private async coveredOf(
    keywordIds: string[],
    date: Date,
  ): Promise<Set<string>> {
    const among = { in: keywordIds };
    const [tracked, checked] = await Promise.all([
      this.prisma.trackedKeyword.findMany({
        where: { active: true, keywordId: among },
        select: {
          keywordId: true,
          appId: true,
          app: { select: { competitors: { select: { id: true } } } },
        },
      }),
      this.prisma.keywordRanking.findMany({
        where: { date: { gte: date }, keywordId: among },
        select: { appId: true, keywordId: true },
      }),
    ]);
    return coveredKeywordIds(
      tracked.map(({ keywordId, appId, app }) => ({
        keywordId,
        appId,
        competitorIds: app.competitors.map((competitor) => competitor.id),
      })),
      checked,
    );
  }
}
