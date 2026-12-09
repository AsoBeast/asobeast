import { SERP_DEPTH } from '@asobeast/shared';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { loadTopTens } from '../rankings/top-ten';
import { addDays, toDateKey } from './days';
import {
  countedLists,
  DayLists,
  KeywordCheck,
  PAIR_MAX_GAP_DAYS,
} from './peer-presence';

export interface PeerSubject {
  id: string;
  storeAppId: string;
}

export interface TrackedCompetitor {
  id: string;
  name: string | null;
  iconUrl: string | null;
}

export interface PeerInputs {
  tracked: number;
  keywordIds: string[];
  keywords: Map<string, DayLists>;
  competitors: Map<string, TrackedCompetitor>;
}

export interface PeerListing {
  storeAppId: string;
  title: string;
  iconUrl: string | null;
  developer: string | null;
}

interface CheckRow {
  keywordId: string;
  date: Date;
  resultCount: number | null;
}

function checksByKeyword(
  rows: readonly CheckRow[],
): Map<string, KeywordCheck[]> {
  const checks = new Map<string, KeywordCheck[]>();
  for (const { keywordId, date, resultCount } of rows) {
    const keywordChecks = checks.get(keywordId) ?? [];
    checks.set(keywordId, keywordChecks);
    keywordChecks.push({ day: toDateKey(date), empty: resultCount === 0 });
  }
  return checks;
}

@Injectable()
export class PeerComparisonReader {
  constructor(private readonly prisma: PrismaService) {}

  async read(
    subject: PeerSubject,
    country: string,
    from: Date,
    to: Date,
  ): Promise<PeerInputs> {
    const tracked = await this.prisma.trackedKeyword.findMany({
      where: { appId: subject.id, keyword: { country } },
      select: { keywordId: true },
    });
    const keywordIds = tracked.map(({ keywordId }) => keywordId);
    if (keywordIds.length === 0) {
      return {
        tracked: 0,
        keywordIds,
        keywords: new Map(),
        competitors: new Map(),
      };
    }
    const lead = addDays(from, -PAIR_MAX_GAP_DAYS);
    const [checkRows, topTens, competitors] = await Promise.all([
      this.prisma.keywordRanking.findMany({
        where: {
          appId: subject.id,
          keywordId: { in: keywordIds },
          date: { gte: lead, lte: to },
        },
        select: { keywordId: true, date: true, resultCount: true },
      }),
      loadTopTens(this.prisma, keywordIds, lead, to),
      this.prisma.app.findMany({
        where: { primaryAppId: subject.id },
        select: { id: true, storeAppId: true, name: true, iconUrl: true },
      }),
    ]);
    const checks = checksByKeyword(checkRows);
    return {
      tracked: keywordIds.length,
      keywordIds,
      keywords: new Map(
        keywordIds.map((keywordId) => [
          keywordId,
          countedLists(checks.get(keywordId) ?? [], topTens.get(keywordId)),
        ]),
      ),
      competitors: new Map(
        competitors.map(({ storeAppId, ...competitor }) => [
          storeAppId,
          competitor,
        ]),
      ),
    };
  }

  async listings(
    storeAppIds: readonly string[],
    keywordIds: readonly string[],
    from: Date,
    to: Date,
  ): Promise<Map<string, PeerListing>> {
    if (storeAppIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<PeerListing[]>`
      SELECT DISTINCT ON ("storeAppId") "storeAppId", title, "iconUrl", developer
      FROM "SerpEntry"
      WHERE "storeAppId" = ANY(${[...storeAppIds]})
        AND "keywordId" = ANY(${[...keywordIds]})
        AND date BETWEEN ${toDateKey(from)}::date AND ${toDateKey(to)}::date
        AND position <= ${SERP_DEPTH}
      ORDER BY "storeAppId", date DESC, position`;
    return new Map(rows.map((row) => [row.storeAppId, row]));
  }

  async developerOf(storeAppId: string, to: Date): Promise<string | null> {
    const rows = await this.prisma.$queryRaw<{ developer: string }[]>`
      SELECT developer
      FROM "SerpEntry"
      WHERE "storeAppId" = ${storeAppId}
        AND date <= ${toDateKey(to)}::date
        AND developer IS NOT NULL
      ORDER BY date DESC, position
      LIMIT 1`;
    return rows[0]?.developer ?? null;
  }
}
