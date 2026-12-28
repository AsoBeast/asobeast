import { Injectable } from '@nestjs/common';
import { AppSummary, VisibilityHistory } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { KeywordLoadBusyError } from '../keyword-load/keyword-load.errors';
import { chunksOf } from '../common/chunks';
import { dayChecks } from '../rankings/day-checks';
import {
  addDays,
  DAY_MS,
  KeywordWindow,
  referenceDate,
  TrackedRow,
  trackedRows,
  visibilityPoints,
} from './analytics.support';
import { BrandKeywords } from './brand-keywords';
import {
  DailyVoice,
  dailyVoices,
  DayVoice,
  dayVoices,
  SHARE_DELTA_DAYS,
  shareOfVoicePoints,
  shareOfVoiceSummary,
} from './share-of-voice';

const CHECKS_PER_KEYWORD = 31;

interface ShareRange {
  from: Date;
  to: Date;
}

const daysOf = ({ from, to }: ShareRange): Date[] =>
  Array.from(
    { length: (to.getTime() - from.getTime()) / DAY_MS + 1 },
    (_, day) => addDays(from, day),
  );

const readsOf = (appIds: readonly string[], days: readonly Date[]) => {
  const daysPerRead = Math.max(
    1,
    Math.floor(CHECKS_PER_KEYWORD / appIds.length),
  );
  return chunksOf(days, daysPerRead).flatMap((part) =>
    chunksOf(appIds, CHECKS_PER_KEYWORD).map((apps) => ({
      appIds: apps,
      days: part,
    })),
  );
};

type Lists = readonly (readonly TrackedRow[])[];

const listsOf = (
  rows: readonly TrackedRow[],
  { excluded }: ShareContext,
): Lists =>
  excluded
    ? [rows, rows.filter((row) => !excluded.has(row.keywordId))]
    : [rows];

const sharesOf = <T>([shareOfVoice, nonBrandedShareOfVoice]: readonly T[]) => ({
  shareOfVoice,
  ...(nonBrandedShareOfVoice === undefined ? {} : { nonBrandedShareOfVoice }),
});

interface ShareScope {
  appId: string;
  country: string | undefined;
}

export interface ShareContext {
  competitorIds: string[];
  excluded: ReadonlySet<string> | null;
}

@Injectable()
export class ShareOfVoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly brands: BrandKeywords,
  ) {}

  async context(scope: ShareScope): Promise<ShareContext> {
    const competitors = await this.prisma.app.findMany({
      where: { primaryAppId: scope.appId },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    const competitorIds = competitors.map(({ id }) => id);
    const excluded =
      competitorIds.length === 0
        ? null
        : await this.brands.excluded(scope.appId, scope.country);
    return { competitorIds, excluded };
  }

  async summary(
    context: ShareContext,
    { rows, referenceDate: reference }: KeywordWindow,
  ): Promise<Pick<AppSummary, 'shareOfVoice' | 'nonBrandedShareOfVoice'>> {
    const { competitorIds } = context;
    if (reference === null || competitorIds.length === 0) {
      const unread = competitorIds.map((): DailyVoice => new Map());
      return { shareOfVoice: shareOfVoiceSummary(rows, unread, reference) };
    }
    const lists = listsOf(rows, context);
    const voices = await this.voices(competitorIds, lists, [
      reference,
      addDays(reference, -SHARE_DELTA_DAYS),
    ]);
    return sharesOf(
      lists.map((list, index) =>
        shareOfVoiceSummary(list, voices[index], reference),
      ),
    );
  }

  async history(
    scope: ShareScope,
    range: ShareRange,
    left?: AbortSignal,
  ): Promise<VisibilityHistory> {
    const [context, reference] = await Promise.all([
      this.context(scope),
      referenceDate(this.prisma, scope),
    ]);
    const rows = await trackedRows(
      this.prisma,
      scope,
      addDays(reference ?? range.from, -1),
      range.to,
    );
    const lists = listsOf(rows, context);
    const voices = await this.voices(
      [scope.appId, ...context.competitorIds],
      lists,
      daysOf(range),
      left,
    );
    const [[you]] = voices;
    const latestPoints = new Map(
      visibilityPoints(rows, reference).map((point) => [
        point.date,
        point.visibility,
      ]),
    );
    return {
      points: [...you].map(([date, voice]) => ({
        date,
        visibility: latestPoints.get(date) ?? voice,
      })),
      ...sharesOf(
        voices.map(([own, ...rivals]) => shareOfVoicePoints(own, rivals)),
      ),
    };
  }

  private async voices(
    appIds: readonly string[],
    lists: Lists,
    days: readonly Date[],
    left?: AbortSignal,
  ): Promise<DailyVoice[][]> {
    const keywordIds = lists[0].map((row) => row.keywordId);
    const parts: DayVoice[][][] = [];
    for (const read of readsOf(appIds, days)) {
      if (left?.aborted) throw new KeywordLoadBusyError();
      const checks = await dayChecks(this.prisma, { ...read, keywordIds });
      parts.push(dayVoices(lists, checks));
    }
    return lists.map((_, index) =>
      dailyVoices(
        appIds,
        parts.flatMap((part) => part[index]),
      ),
    );
  }
}
