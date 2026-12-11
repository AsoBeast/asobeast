import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import { missingListing } from '../apps/missing-listing';
import {
  ActionsMetadataAudit,
  MetadataService,
} from '../metadata/metadata.service';
import { ActionContextLoader } from './action-context';
import {
  ActionPreviewService,
  ActionPreviewUnavailableError,
} from './action-preview.service';
import {
  actionContext,
  contextApp,
  dailyBudget,
} from './rules/rule-context.fixture';

const NOW = new Date('2026-12-08T12:00:00Z');

const audit: ActionsMetadataAudit = {
  appId: 'app_1',
  store: Store.GOOGLE_PLAY,
  fields: [],
  coverage: [],
  keywordFieldSuggestion: null,
  country: 'us',
  placements: new Map(),
  subtitleUnread: false,
};

const build = (
  context = actionContext([contextApp({ store: 'GOOGLE_PLAY' })]),
) => {
  const loader = { load: jest.fn().mockResolvedValue(context) };
  const metadata = { auditForActions: jest.fn().mockResolvedValue(audit) };
  const service = new ActionPreviewService(
    loader as unknown as ActionContextLoader,
    metadata as unknown as MetadataService,
  );
  return { service, loader, metadata };
};

describe('ActionPreviewService', () => {
  it('loads only the apps it is asked for', async () => {
    const { service, loader } = build();
    const budget = dailyBudget();

    await service.context(budget, NOW, ['app_1']);

    expect(loader.load).toHaveBeenCalledWith(budget, NOW, ['app_1']);
  });

  it('loads every app when none is named', async () => {
    const { service, loader } = build();
    const budget = dailyBudget();

    await service.context(budget, NOW);

    expect(loader.load).toHaveBeenCalledWith(budget, NOW, undefined);
  });

  it('audits the draft in each market it names', async () => {
    const { service, loader, metadata } = build();
    const draft = { texts: { title: 'Snap Studio' }, localization: null };

    const preview = await service.preview(
      { appId: 'app_1', countries: ['us', 'gb'], draft },
      dailyBudget(),
      NOW,
    );

    expect(metadata.auditForActions.mock.calls).toEqual([
      ['app_1', 'us', draft],
      ['app_1', 'gb', draft],
    ]);
    expect(loader.load).toHaveBeenCalledWith(expect.anything(), NOW, ['app_1']);
    expect(preview).toEqual({ resolves: [], opens: [], held: [] });
  });

  it('refuses a preview when the baseline could not load the app', async () => {
    const { service } = build(actionContext([]));

    await expect(
      service.preview(
        {
          appId: 'app_1',
          countries: ['us'],
          draft: { texts: { title: 'Snap Studio' }, localization: null },
        },
        dailyBudget(),
        NOW,
      ),
    ).rejects.toThrow(ActionPreviewUnavailableError);
  });

  it('skips a drafted market without a listing', async () => {
    const debug = jest
      .spyOn(Logger.prototype, 'debug')
      .mockImplementation(() => undefined);
    const { service, metadata } = build();
    metadata.auditForActions
      .mockRejectedValueOnce(missingListing('gb'))
      .mockResolvedValueOnce(audit);

    const preview = await service.preview(
      {
        appId: 'app_1',
        countries: ['gb', 'us'],
        draft: { texts: {}, localization: null },
      },
      dailyBudget(),
      NOW,
    );

    expect(preview).toEqual({ resolves: [], opens: [], held: [] });
    expect(debug).toHaveBeenCalledWith(
      expect.stringContaining(
        'no gb metadata for app app_1 in this draft preview',
      ),
    );
    debug.mockRestore();
  });

  it('refuses a preview when no market it names has a listing', async () => {
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    const { service, metadata } = build();
    metadata.auditForActions.mockRejectedValue(missingListing('de'));

    await expect(
      service.preview(
        {
          appId: 'app_1',
          countries: ['de'],
          draft: { texts: { title: 'Snap Studio' }, localization: null },
        },
        dailyBudget(),
        NOW,
      ),
    ).rejects.toThrow(
      new ActionPreviewUnavailableError(
        'app_1',
        'no market of the draft has a listing',
      ),
    );
    jest.restoreAllMocks();
  });
});
