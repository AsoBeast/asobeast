import { DailyBudget } from '@asobeast/shared';
import { ListingDraftTexts } from '../../metadata/draft-coverage';
import { ActionPreview } from '../action-preview';
import { ActionPreviewService } from '../action-preview.service';

export interface DraftDryRun {
  appId: string;
  country: string;
  texts: ListingDraftTexts;
  budget: DailyBudget;
  now: Date;
}

export interface DraftDryRunServices {
  actions: Pick<ActionPreviewService, 'preview'>;
}

export interface DraftDryRunResult {
  markets: string[];
  preview: ActionPreview;
}

export async function draftDryRun(
  { appId, country, texts, budget, now }: DraftDryRun,
  { actions }: DraftDryRunServices,
): Promise<DraftDryRunResult> {
  const preview = await actions.preview(
    { appId, countries: [country], draft: { texts, localization: null } },
    budget,
    now,
  );
  return { markets: [country], preview };
}
