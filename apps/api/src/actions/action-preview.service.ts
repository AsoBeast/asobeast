import { Injectable, Logger } from '@nestjs/common';
import { DailyBudget } from '@asobeast/shared';
import { ListingDraft, MetadataService } from '../metadata/metadata.service';
import {
  ActionContext,
  ActionContextLoader,
  messageOf,
} from './action-context';
import { auditMarkets } from './action-market-metadata';
import {
  ActionPreview,
  previewActions,
  withDraftedMarket,
} from './action-preview';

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
    const [baseline, drafted] = await Promise.all([
      this.context(budget, now, [appId]),
      auditMarkets(
        countries,
        (country) => this.metadata.auditForActions(appId, country, draft),
        (country, error) =>
          this.logger.debug(
            `no ${country} metadata for app ${appId} in this draft preview: ${messageOf(error)}`,
          ),
      ),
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
    );
  }
}
