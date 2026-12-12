import { Store } from '@prisma/client';
import {
  CoveragePreviewRequest,
  DailyBudget,
  defaultLocalizationIn,
  DefaultingListing,
} from '@asobeast/shared';
import { CoveragePreviewService } from '../../metadata/coverage-preview.service';
import { ListingDraftTexts } from '../../metadata/draft-coverage';
import { ActionPreview } from '../action-preview';
import { ActionPreviewService } from '../action-preview.service';
import { draftPreviewRequest } from '../draft-actions';

export interface DraftDryRun {
  appId: string;
  country: string;
  texts: ListingDraftTexts;
  budget: DailyBudget;
  now: Date;
}

export interface DraftedApp extends DefaultingListing {
  store: Store;
}

export interface DraftDryRunServices {
  findApp: (appId: string) => Promise<DraftedApp | null>;
  coverage: Pick<CoveragePreviewService, 'preview'>;
  actions: Pick<ActionPreviewService, 'preview'>;
}

export interface DraftDryRunResult {
  markets: string[];
  preview: ActionPreview;
}

const coverageRequestOf = (
  app: DraftedApp,
  country: string,
  texts: ListingDraftTexts,
): CoveragePreviewRequest =>
  app.store === Store.APP_STORE
    ? { ...texts, localization: defaultLocalizationIn(app, country) }
    : { ...texts, country };

export async function draftDryRun(
  { appId, country, texts, budget, now }: DraftDryRun,
  { findApp, coverage, actions }: DraftDryRunServices,
): Promise<DraftDryRunResult> {
  const app = await findApp(appId);
  if (!app) throw new Error(`no app ${appId} in this workspace`);
  const request = coverageRequestOf(app, country, texts);
  const judged = await coverage.preview(appId, request);
  if (!judged.markets.includes(country)) {
    throw new Error(`${country.toUpperCase()} is not a market of app ${appId}`);
  }
  const preview = await actions.preview(
    draftPreviewRequest(request, judged),
    budget,
    now,
  );
  return { markets: judged.markets, preview };
}
