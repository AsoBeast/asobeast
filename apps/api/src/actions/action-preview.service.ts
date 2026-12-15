import { Injectable, Logger } from '@nestjs/common';
import { ActionEvidence, DailyBudget, isActionRule } from '@asobeast/shared';
import { ListingDraft, MetadataService } from '../metadata/metadata.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActionContext,
  ActionContextLoader,
  messageOf,
} from './action-context';
import { auditMarkets } from './action-market-metadata';
import {
  ActionPreview,
  PreviewedAction,
  previewActions,
  withDraftedMarket,
} from './action-preview';
import { WAITING_STATUSES } from './action-writes';
import { DRAFT_PREVIEW_RULES } from './draft-actions';
import { lintFieldOf } from './rules/metadata-fix-lint';

export interface ListingDraftRequest {
  appId: string;
  countries: readonly string[];
  draft: ListingDraft;
}

export class ActionPreviewUnavailableError extends Error {
  constructor(appId: string, reason = 'its actions could not be loaded') {
    super(`no draft preview for app ${appId}: ${reason}`);
  }
}

@Injectable()
export class ActionPreviewService {
  private readonly logger = new Logger(ActionPreviewService.name);

  constructor(
    private readonly loader: ActionContextLoader,
    private readonly metadata: MetadataService,
    private readonly prisma: PrismaService,
  ) {}

  context(
    budget: DailyBudget,
    now: Date,
    appIds?: readonly string[],
  ): Promise<ActionContext> {
    return this.loader.load(budget, now, appIds);
  }

  async preview(
    { appId, countries, draft }: ListingDraftRequest,
    budget: DailyBudget,
    now: Date,
  ): Promise<ActionPreview> {
    const [baseline, drafted, waiting] = await Promise.all([
      this.context(budget, now, [appId]),
      auditMarkets(
        countries,
        (country) => this.metadata.auditForActions(appId, country, draft),
        (country, error) =>
          this.logger.debug(
            `no ${country} metadata for app ${appId} in this draft preview: ${messageOf(error)}`,
          ),
      ),
      this.waitingActions(appId),
    ]);
    if (!baseline.apps.some((app) => app.id === appId)) {
      throw new ActionPreviewUnavailableError(appId);
    }
    if (countries.length > 0 && drafted.length === 0) {
      throw new ActionPreviewUnavailableError(
        appId,
        'no market of the draft has a listing',
      );
    }
    return previewActions(
      baseline,
      drafted.reduce(
        (context, market) => withDraftedMarket(context, appId, market),
        baseline,
      ),
      now,
      waiting,
    );
  }

  private async waitingActions(appId: string): Promise<PreviewedAction[]> {
    const rows = await this.prisma.actionItem.findMany({
      where: {
        appId,
        rule: { in: [...DRAFT_PREVIEW_RULES] },
        status: { in: [...WAITING_STATUSES] },
      },
      select: {
        fingerprint: true,
        rule: true,
        appId: true,
        country: true,
        keywordId: true,
        evidence: true,
      },
    });
    return rows.flatMap(({ rule, evidence, ...row }) =>
      isActionRule(rule)
        ? [
            {
              ...row,
              rule,
              discriminator: lintFieldOf(evidence),
              withheld: false,
              evidence: evidence as unknown as ActionEvidence,
            },
          ]
        : [],
    );
  }
}
