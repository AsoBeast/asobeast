import { Injectable } from '@nestjs/common';
import { AppSummary, VisibilityHistory } from '@asobeast/shared';
import { PrismaService } from '../prisma/prisma.service';
import { KeywordLoadBusyError } from '../keyword-load/keyword-load.errors';
import { checkHistories, HistoryWindow } from '../rankings/check-histories';
import { addDays, KeywordWindow, TrackedRow } from './analytics.support';
import { BrandKeywords } from './brand-keywords';
import {
  RivalVoice,
  rivalVoice,
  SHARE_DELTA_DAYS,
  shareOfVoicePoints,
  shareOfVoiceSummary,
} from './share-of-voice';

export interface ShareRange {
  from: Date;
  to: Date;
}

const PART_DAYS = 31;

function partsOf({ from, to }: ShareRange): ShareRange[] {
  const parts: ShareRange[] = [];
  for (let start = from; start <= to; start = addDays(start, PART_DAYS)) {
    const end = addDays(start, PART_DAYS - 1);
    parts.push({ from: start, to: end < to ? end : to });
  }
  return parts;
}

interface RivalReads {
  windows: readonly HistoryWindow[];
  left?: AbortSignal;
}

interface ShareScope {
  appId: string;
  country: string | undefined;
}

export interface ShareContext {
  competitorIds: string[];
  excluded: ReadonlySet<string> | null;
}

type Measure<T> = (
  rows: readonly TrackedRow[],
  rivals: readonly RivalVoice[],
) => T;

interface Shares<T> {
  shareOfVoice: T;
  nonBrandedShareOfVoice?: T;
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
    { rows, referenceDate }: KeywordWindow,
  ): Promise<Pick<AppSummary, 'shareOfVoice' | 'nonBrandedShareOfVoice'>> {
    const { competitorIds } = context;
    if (referenceDate === null || competitorIds.length === 0) {
      const unread = competitorIds.map((): RivalVoice => new Map());
      return { shareOfVoice: shareOfVoiceSummary(rows, unread, referenceDate) };
    }
    return this.measured(
      context,
      rows,
      {
        windows: [
          { in: [referenceDate, addDays(referenceDate, -SHARE_DELTA_DAYS)] },
        ],
      },
      (rows, rivals) => shareOfVoiceSummary(rows, rivals, referenceDate),
    );
  }

  async history(
    scope: ShareScope,
    rows: readonly TrackedRow[],
    range: ShareRange,
    left?: AbortSignal,
  ): Promise<
    Pick<VisibilityHistory, 'shareOfVoice' | 'nonBrandedShareOfVoice'>
  > {
    const context = await this.context(scope);
    if (context.competitorIds.length === 0) {
      return { shareOfVoice: [] };
    }
    return this.measured(
      context,
      rows,
      { windows: partsOf(range), left },
      shareOfVoicePoints,
    );
  }

  private async measured<T>(
    { competitorIds, excluded }: ShareContext,
    rows: readonly TrackedRow[],
    reads: RivalReads,
    measure: Measure<T>,
  ): Promise<Shares<T>> {
    const lists = excluded
      ? [rows, rows.filter((row) => !excluded.has(row.keywordId))]
      : [rows];
    const voices: RivalVoice[][] = [];
    for (const competitorId of competitorIds) {
      voices.push(await this.voicesOf(competitorId, lists, reads));
    }
    const [shareOfVoice, nonBrandedShareOfVoice] = lists.map((list, index) =>
      measure(
        list,
        voices.map((voice) => voice[index]),
      ),
    );
    return {
      shareOfVoice,
      ...(excluded ? { nonBrandedShareOfVoice } : {}),
    };
  }

  private async voicesOf(
    competitorId: string,
    lists: readonly (readonly TrackedRow[])[],
    { windows, left }: RivalReads,
  ): Promise<RivalVoice[]> {
    const parts: RivalVoice[][] = [];
    for (const window of windows) {
      if (left?.aborted) throw new KeywordLoadBusyError();
      parts.push(await this.voicesWithin(competitorId, lists, window));
    }
    return lists.map(
      (_, index) => new Map(parts.flatMap((part) => [...part[index]])),
    );
  }

  private async voicesWithin(
    competitorId: string,
    lists: readonly (readonly TrackedRow[])[],
    window: HistoryWindow,
  ): Promise<RivalVoice[]> {
    const [everyKeyword] = lists;
    const histories = await checkHistories(
      this.prisma,
      competitorId,
      everyKeyword.map((row) => row.keywordId),
      window,
    );
    return lists.map((rows) => rivalVoice(rows, histories));
  }
}
