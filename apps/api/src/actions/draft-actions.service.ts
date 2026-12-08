import { Injectable, Logger } from '@nestjs/common';
import {
  ActionStatus,
  CoveragePreviewRequest,
  CoveragePreviewResult,
  DraftActionPreview,
} from '@asobeast/shared';
import { DailyBudgetService } from '../jobs/daily-budget.service';
import { CoveragePreviewService } from '../metadata/coverage-preview.service';
import { PrismaService } from '../prisma/prisma.service';
import { messageOf } from './action-context';
import {
  ActionPreviewService,
  ActionPreviewUnavailableError,
} from './action-preview.service';
import {
  draftActionPreview,
  draftTexts,
  listingActions,
  previewedFingerprints,
  previewedKeywordIds,
} from './draft-actions';

@Injectable()
export class DraftActionsService {
  private readonly logger = new Logger(DraftActionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly coverage: CoveragePreviewService,
    private readonly previews: ActionPreviewService,
    private readonly budgets: DailyBudgetService,
  ) {}

  async preview(
    appId: string,
    request: CoveragePreviewRequest,
  ): Promise<CoveragePreviewResult> {
    const result = await this.coverage.preview(appId, request);
    try {
      return { ...result, actions: await this.actions(request, result) };
    } catch (error) {
      const message = `Draft action preview skipped for app ${appId}: ${messageOf(error)}`;
      if (error instanceof ActionPreviewUnavailableError) {
        this.logger.debug(message);
      } else {
        this.logger.warn(message);
      }
      return result;
    }
  }

  private async actions(
    request: CoveragePreviewRequest,
    result: CoveragePreviewResult,
  ): Promise<DraftActionPreview> {
    const now = new Date();
    const preview = listingActions(
      await this.previews.preview(
        {
          appId: result.appId,
          countries: result.markets,
          draft: {
            texts: draftTexts(request),
            localization: result.localization ?? null,
          },
        },
        await this.budgets.estimate(),
        now,
      ),
    );
    const fingerprints = previewedFingerprints(preview);
    const keywordIds = previewedKeywordIds(preview);
    const [actions, keywords] = await Promise.all([
      fingerprints.length === 0
        ? []
        : this.prisma.actionItem.findMany({
            where: { fingerprint: { in: fingerprints } },
            select: {
              id: true,
              fingerprint: true,
              status: true,
              lastSeenAt: true,
              closedAt: true,
              verifiedAt: true,
              snoozedUntil: true,
              reopenCount: true,
            },
          }),
      keywordIds.length === 0
        ? []
        : this.prisma.keyword.findMany({
            where: { id: { in: keywordIds } },
            select: { id: true, text: true },
          }),
    ]);
    return draftActionPreview(
      preview,
      {
        actions: new Map(
          actions.map((row) => [
            row.fingerprint,
            { ...row, status: row.status as ActionStatus },
          ]),
        ),
        keywords: new Map(keywords.map((row) => [row.id, row.text])),
      },
      now,
    );
  }
}
