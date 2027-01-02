import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  CHANGE_TEXT_FIELDS,
  type ChangeTextField,
  isChangeTextField,
} from '@asobeast/shared';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import {
  type PairedEventTexts,
  type SnapshotCandidate,
  matchesStoredLength,
  pairEventSnapshots,
  parseStoredLength,
  shouldBackfillApp,
  snapshotWindowStart,
} from './listing-text-pairs';
import { textHash } from './listing-texts';

export const BACKFILL_BUDGET_MS = 10 * 60 * 1000;
const BUDGET_WARNING =
  'listing text backfill stopped at its time budget and will continue on the next run';

export interface BackfillOptions {
  budgetMs?: number;
  clock?: () => number;
}

export interface BackfillResult {
  count: number;
  complete: boolean;
}

interface BackfillBudget {
  startedAt: number;
  budgetMs: number;
  clock: () => number;
}

interface BackfillStepResult {
  count: number;
  exhausted: boolean;
}

interface UnlinkedEventRow {
  id: string;
  country: string | null;
  localization: string | null;
  field: string;
  before: string | null;
  after: string | null;
  capturedAt: Date;
}

type TextFieldEvent = UnlinkedEventRow & { field: ChangeTextField };

interface MissingTextRow {
  field: ChangeTextField;
  text: string;
  hash: string;
}

function listingFilterSql(
  country: string | null,
  localization: string | null,
): Prisma.Sql {
  const countryClause =
    country === null
      ? Prisma.sql`s."country" IS NULL`
      : Prisma.sql`s."country" = ${country}`;
  const localizationClause =
    localization === null
      ? Prisma.sql`s."localization" IS NULL`
      : Prisma.sql`s."localization" = ${localization}`;
  return Prisma.sql`${countryClause} AND ${localizationClause}`;
}

function snapshotColumnSql(field: ChangeTextField): Prisma.Sql {
  return field === 'summary'
    ? Prisma.sql`s."summary"`
    : Prisma.sql`s."description"`;
}

function budgetExhausted(budget: BackfillBudget): boolean {
  return budget.clock() - budget.startedAt >= budget.budgetMs;
}

@Injectable()
export class ListingTextBackfillService {
  private readonly logger = new Logger(ListingTextBackfillService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
    private readonly crossTenant: CrossTenantAccess,
  ) {}

  backfill(
    now = new Date(),
    options: BackfillOptions = {},
  ): Promise<BackfillResult> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      'listing text backfill reads every workspace',
      () => this.backfillEveryApp(now, options),
    );
  }

  private async backfillEveryApp(
    now: Date,
    options: BackfillOptions,
  ): Promise<BackfillResult> {
    const clock = options.clock ?? (() => Date.now());
    const budget: BackfillBudget = {
      startedAt: clock(),
      budgetMs: options.budgetMs ?? BACKFILL_BUDGET_MS,
      clock,
    };
    const windowStart = snapshotWindowStart(
      this.config.get('RETENTION_SNAPSHOTS_DAYS', { infer: true }),
      now,
    );
    const apps = await this.prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM "App" ORDER BY id
    `;

    let total = 0;
    let complete = true;
    for (const { id } of apps) {
      if (budgetExhausted(budget)) {
        complete = false;
        this.logger.warn(BUDGET_WARNING);
        break;
      }
      const result = await this.backfillApp(id, windowStart, budget);
      total += result.count;
      if (result.exhausted) {
        complete = false;
        this.logger.warn(BUDGET_WARNING);
        break;
      }
    }
    return { count: total, complete };
  }

  private async backfillApp(
    appId: string,
    windowStart: Date | null,
    budget: BackfillBudget,
  ): Promise<BackfillStepResult> {
    if (!(await this.needsBackfill(appId, windowStart))) {
      return { count: 0, exhausted: false };
    }
    const stored = await this.storeSnapshotTexts(appId, budget);
    if (stored.exhausted) {
      return stored;
    }
    const linked = await this.linkAppEvents(appId, windowStart, budget);
    return {
      count: stored.count + linked.count,
      exhausted: linked.exhausted,
    };
  }

  private async needsBackfill(
    appId: string,
    windowStart: Date | null,
  ): Promise<boolean> {
    const [snapshotRow] = await this.prisma.$queryRaw<
      [{ latestSnapshotAt: Date | null }]
    >`
      SELECT MAX("capturedAt") AS "latestSnapshotAt"
      FROM "AppSnapshot"
      WHERE "appId" = ${appId}
    `;
    const latestSnapshotAt = snapshotRow?.latestSnapshotAt ?? null;
    if (latestSnapshotAt === null) {
      return false;
    }

    const [textRow] = await this.prisma.$queryRaw<
      [{ latestTextAt: Date | null }]
    >`
      SELECT MAX("createdAt") AS "latestTextAt"
      FROM "ListingText"
      WHERE "appId" = ${appId}
    `;
    const latestTextAt = textRow?.latestTextAt ?? null;
    const hasUnlinkedEventInWindow =
      latestTextAt !== null && latestTextAt >= latestSnapshotAt
        ? await this.hasUnlinkedTextEvent(appId, windowStart)
        : false;

    return shouldBackfillApp({
      latestSnapshotAt,
      latestTextAt,
      hasUnlinkedEventInWindow,
    });
  }

  private async hasUnlinkedTextEvent(
    appId: string,
    windowStart: Date | null,
  ): Promise<boolean> {
    const row = await this.prisma.changeEvent.findFirst({
      where: {
        appId,
        field: { in: [...CHANGE_TEXT_FIELDS] },
        afterTextId: null,
        ...(windowStart ? { capturedAt: { gte: windowStart } } : {}),
      },
      select: { id: true },
    });
    return row !== null;
  }

  private async storeSnapshotTexts(
    appId: string,
    budget: BackfillBudget,
  ): Promise<BackfillStepResult> {
    const descriptions = await this.missingDescriptions(appId);
    if (budgetExhausted(budget)) {
      const count = await this.insertMissingTexts(appId, descriptions);
      return { count, exhausted: true };
    }
    const summaries = await this.missingSummaries(appId);
    const count = await this.insertMissingTexts(appId, [
      ...descriptions,
      ...summaries,
    ]);
    return { count, exhausted: budgetExhausted(budget) };
  }

  private missingDescriptions(appId: string): Promise<MissingTextRow[]> {
    return this.prisma.$queryRaw<MissingTextRow[]>`
      SELECT DISTINCT
        'description'::text AS "field",
        s."description" AS "text",
        encode(sha256(convert_to(s."description", 'UTF8')), 'hex') AS "hash"
      FROM "AppSnapshot" s
      WHERE s."appId" = ${appId}
        AND NOT EXISTS (
          SELECT 1 FROM "ListingText" lt
          WHERE lt."appId" = s."appId"
            AND lt."field" = 'description'
            AND lt."hash" = encode(sha256(convert_to(s."description", 'UTF8')), 'hex')
        )
    `;
  }

  private missingSummaries(appId: string): Promise<MissingTextRow[]> {
    return this.prisma.$queryRaw<MissingTextRow[]>`
      SELECT DISTINCT
        'summary'::text AS "field",
        s."summary" AS "text",
        encode(sha256(convert_to(s."summary", 'UTF8')), 'hex') AS "hash"
      FROM "AppSnapshot" s
      WHERE s."appId" = ${appId}
        AND s."summary" IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM "ListingText" lt
          WHERE lt."appId" = s."appId"
            AND lt."field" = 'summary'
            AND lt."hash" = encode(sha256(convert_to(s."summary", 'UTF8')), 'hex')
        )
    `;
  }

  private async insertMissingTexts(
    appId: string,
    rows: readonly MissingTextRow[],
  ): Promise<number> {
    if (rows.length === 0) {
      return 0;
    }
    const { count } = await this.prisma.listingText.createMany({
      data: rows.map(({ field, text, hash }) => ({
        appId,
        field,
        text,
        hash,
      })),
      skipDuplicates: true,
    });
    return count;
  }

  private async linkAppEvents(
    appId: string,
    windowStart: Date | null,
    budget: BackfillBudget,
  ): Promise<BackfillStepResult> {
    const windowClause = windowStart
      ? Prisma.sql`AND "capturedAt" >= ${windowStart}`
      : Prisma.empty;
    const events = await this.prisma.$queryRaw<UnlinkedEventRow[]>`
      SELECT id, country, localization, field, before, after, "capturedAt"
      FROM "ChangeEvent"
      WHERE "appId" = ${appId}
        AND field IN ('summary', 'description')
        AND "afterTextId" IS NULL
        ${windowClause}
      ORDER BY "capturedAt" DESC, id DESC
    `;

    let linked = 0;
    for (const event of events) {
      if (budgetExhausted(budget)) {
        return { count: linked, exhausted: true };
      }
      if (await this.linkEvent(appId, event)) {
        linked += 1;
      }
    }
    return { count: linked, exhausted: false };
  }

  private async linkEvent(
    appId: string,
    event: UnlinkedEventRow,
  ): Promise<boolean> {
    if (!isChangeTextField(event.field)) {
      return false;
    }
    const textEvent: TextFieldEvent = { ...event, field: event.field };
    const afterCandidate = await this.findCandidate(
      appId,
      textEvent,
      Prisma.sql`s."capturedAt" <= ${textEvent.capturedAt}`,
    );
    if (!matchesStoredLength(afterCandidate, textEvent.after)) {
      return false;
    }
    const beforeCandidate =
      parseStoredLength(textEvent.before) !== null
        ? await this.findCandidate(
            appId,
            textEvent,
            Prisma.sql`s."capturedAt" < ${afterCandidate.capturedAt}`,
          )
        : null;
    const paired = pairEventSnapshots(
      textEvent,
      afterCandidate,
      beforeCandidate,
    );
    if (paired === null) {
      return false;
    }
    const ids = await this.resolveTextIds(appId, textEvent.field, paired);
    if (ids.afterTextId === null) {
      return false;
    }
    const { count } = await this.prisma.changeEvent.updateMany({
      where: { id: textEvent.id, afterTextId: null },
      data: {
        afterTextId: ids.afterTextId,
        ...(ids.beforeTextId ? { beforeTextId: ids.beforeTextId } : {}),
      },
    });
    return count > 0;
  }

  private async findCandidate(
    appId: string,
    event: TextFieldEvent,
    timeFilter: Prisma.Sql,
  ): Promise<SnapshotCandidate | null> {
    const listing = listingFilterSql(event.country, event.localization);
    const column = snapshotColumnSql(event.field);
    const rows = await this.prisma.$queryRaw<SnapshotCandidate[]>`
      SELECT s."id", s."capturedAt", ${column} AS "text"
      FROM "AppSnapshot" s
      WHERE s."appId" = ${appId}
        AND ${listing}
        AND ${timeFilter}
      ORDER BY s."country", s."localization", s."capturedAt" DESC, s."id" DESC
      LIMIT 1
    `;
    return rows[0] ?? null;
  }

  private async resolveTextIds(
    appId: string,
    field: ChangeTextField,
    paired: PairedEventTexts,
  ): Promise<{ beforeTextId: string | null; afterTextId: string | null }> {
    const beforeHash =
      paired.beforeText !== null ? textHash(paired.beforeText) : null;
    const afterHash = textHash(paired.afterText);
    const hashes = beforeHash ? [beforeHash, afterHash] : [afterHash];
    const existing = await this.prisma.listingText.findMany({
      where: {
        appId,
        field,
        hash: { in: hashes },
      },
      select: { id: true, hash: true },
    });
    const byHash = new Map(existing.map((row) => [row.hash, row.id]));
    const afterTextId =
      byHash.get(afterHash) ??
      (await this.upsertText(appId, field, paired.afterText, afterHash));
    const beforeTextId =
      paired.beforeText === null || beforeHash === null
        ? null
        : (byHash.get(beforeHash) ??
          (await this.upsertText(appId, field, paired.beforeText, beforeHash)));
    return { beforeTextId, afterTextId };
  }

  private async upsertText(
    appId: string,
    field: ChangeTextField,
    text: string,
    hash: string,
  ): Promise<string> {
    const row = await this.prisma.listingText.upsert({
      where: {
        appId_field_hash: { appId, field, hash },
      },
      create: { appId, field, text, hash },
      update: {},
      select: { id: true },
    });
    return row.id;
  }
}
