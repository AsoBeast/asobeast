import { Injectable } from '@nestjs/common';
import { DailyBudget } from '@asobeast/shared';
import { ListingDraftTexts } from '../metadata/draft-coverage';
import { MetadataService } from '../metadata/metadata.service';
import { ActionContext, ActionContextLoader } from './action-context';
import {
  ActionPreview,
  previewActions,
  withDraftedMarket,
} from './action-preview';

export interface ListingDraftRequest {
  appId: string;
  country: string;
  draft: ListingDraftTexts;
}

@Injectable()
export class ActionPreviewService {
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
    { appId, country, draft }: ListingDraftRequest,
    budget: DailyBudget,
    now: Date,
  ): Promise<ActionPreview> {
    const [baseline, drafted] = await Promise.all([
      this.context(budget, now, [appId]),
      this.metadata.auditForActions(appId, country, draft),
    ]);
    return previewActions(
      baseline,
      withDraftedMarket(baseline, appId, {
        country,
        coverage: drafted.coverage,
        fields: drafted.fields,
        placements: drafted.placements,
      }),
      now,
    );
  }
}
