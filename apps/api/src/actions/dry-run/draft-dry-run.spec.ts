import { Store } from '@prisma/client';
import { CoveragePreviewResult, DailyBudget } from '@asobeast/shared';
import { ActionPreview } from '../action-preview';
import { draftDryRun, DraftDryRunServices } from './draft-dry-run';

const NOW = new Date('2026-12-11T12:00:00.000Z');
const BUDGET = {} as DailyBudget;
const PREVIEW: ActionPreview = { resolves: [], opens: [], held: [] };
const TEXTS = { subtitle: 'Zugticket und Fahrplan' };

const coverageOf = (
  overrides: Partial<CoveragePreviewResult>,
): CoveragePreviewResult =>
  ({
    appId: 'app-1',
    store: Store.APP_STORE,
    markets: [],
    waitingMarkets: [],
    ...overrides,
  }) as CoveragePreviewResult;

const servicesFor = (
  app: { store: Store; country: string; defaultLocalization: string | null },
  coverage: CoveragePreviewResult,
) => {
  const services = {
    findApp: jest.fn().mockResolvedValue(app),
    coverage: { preview: jest.fn().mockResolvedValue(coverage) },
    actions: { preview: jest.fn().mockResolvedValue(PREVIEW) },
  };
  return services as typeof services & DraftDryRunServices;
};

const run = (country: string) => ({
  appId: 'app-1',
  country,
  texts: TEXTS,
  budget: BUDGET,
  now: NOW,
});

describe('draftDryRun', () => {
  it('drafts every market that reads the localization of the named country, as the web preview does', async () => {
    const services = servicesFor(
      { store: Store.APP_STORE, country: 'ch', defaultLocalization: null },
      coverageOf({ localization: 'de', markets: ['ch', 'de', 'at'] }),
    );

    const result = await draftDryRun(run('ch'), services);

    expect(services.coverage.preview).toHaveBeenCalledWith('app-1', {
      ...TEXTS,
      localization: 'de',
    });
    expect(services.actions.preview).toHaveBeenCalledWith(
      {
        appId: 'app-1',
        countries: ['ch', 'de', 'at'],
        draft: { texts: TEXTS, localization: 'de' },
      },
      BUDGET,
      NOW,
    );
    expect(result).toEqual({ markets: ['ch', 'de', 'at'], preview: PREVIEW });
  });

  it('drafts the Google Play market by its country', async () => {
    const texts = { shortDescription: 'Train tickets' };
    const services = servicesFor(
      { store: Store.GOOGLE_PLAY, country: 'us', defaultLocalization: null },
      coverageOf({ store: Store.GOOGLE_PLAY, country: 'gb', markets: ['gb'] }),
    );

    await draftDryRun({ ...run('gb'), texts }, services);

    expect(services.coverage.preview).toHaveBeenCalledWith('app-1', {
      ...texts,
      country: 'gb',
    });
    expect(services.actions.preview).toHaveBeenCalledWith(
      {
        appId: 'app-1',
        countries: ['gb'],
        draft: { texts, localization: null },
      },
      BUDGET,
      NOW,
    );
  });

  it('refuses a country the draft does not reach', async () => {
    const services = servicesFor(
      { store: Store.APP_STORE, country: 'de', defaultLocalization: null },
      coverageOf({ localization: 'fr', markets: ['fr'] }),
    );

    await expect(draftDryRun(run('ch'), services)).rejects.toThrow(
      'CH is not a market of app app-1',
    );
    expect(services.actions.preview).not.toHaveBeenCalled();
  });

  it('refuses an app the workspace does not hold', async () => {
    const services = servicesFor(
      { store: Store.APP_STORE, country: 'ch', defaultLocalization: null },
      coverageOf({}),
    );
    services.findApp.mockResolvedValue(null);

    await expect(draftDryRun(run('ch'), services)).rejects.toThrow(
      'no app app-1 in this workspace',
    );
    expect(services.coverage.preview).not.toHaveBeenCalled();
  });
});
