import { Injectable, Logger } from '@nestjs/common';
import { ActionEvidence, DailyBudget, isActionRule } from '@asobeast/shared';
import { ListingDraft, MetadataService } from '../metadata/metadata.service';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  ActionContext,
  ActionContextLoader,
  messageOf,
} from './action-context';
import { ActionMarketMetadata, auditMarkets } from './action-market-metadata';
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
    private readonly keywords: KeywordsService,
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
    request: ListingDraftRequest,
    budget: DailyBudget,
    now: Date,
  ): Promise<ActionPreview> {
    const { appId, countries } = request;
    const [baseline, drafted, waiting] = await Promise.all([
      this.context(budget, now, [appId]),
      this.draftedMarkets(request),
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

  private async draftedMarkets({
    appId,
    countries,
    draft,
  }: ListingDraftRequest): Promise<ActionMarketMetadata[]> {
    const tracked = await this.keywords.listTracked(
      appId,
      undefined,
      undefined,
      { brandFacts: true },
    );
    const listings = await this.metadata.listingsOf(appId, tracked, countries);
    return auditMarkets(
      countries,
      (country) =>
        this.metadata.auditForActions(appId, country, listings, draft),
      (country, error) =>
        this.logger.debug(
          `no ${country} metadata for app ${appId} in this draft preview: ${messageOf(error)}`,
        ),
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
