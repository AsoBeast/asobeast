import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import { missingListing } from '../apps/missing-listing';
import {
  ActionsMetadataAudit,
  MetadataService,
} from '../metadata/metadata.service';
import { ActionCoverageRow } from '../metadata/listing-audit-builder';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { ActionContextLoader } from './action-context';
import {
  ActionPreviewService,
  ActionPreviewUnavailableError,
} from './action-preview.service';
import {
  actionContext,
  contextApp,
  dailyBudget,
  detectedAction,
  trackedKeyword,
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

const LISTINGS = { active: [], sources: {} };

const build = (
  context = actionContext([contextApp({ store: 'GOOGLE_PLAY' })]),
  waiting: unknown[] = [],
) => {
  const loader = { load: jest.fn().mockResolvedValue(context) };
  const metadata = {
    listingsOf: jest.fn().mockResolvedValue(LISTINGS),
    auditForActions: jest.fn().mockResolvedValue(audit),
  };
  const keywords = { listTracked: jest.fn().mockResolvedValue([]) };
  const prisma = {
    actionItem: { findMany: jest.fn().mockResolvedValue(waiting) },
  };
  const service = new ActionPreviewService(
    loader as unknown as ActionContextLoader,
    metadata as unknown as MetadataService,
    keywords as unknown as KeywordsService,
    prisma as unknown as PrismaService,
  );
  return { service, loader, metadata, prisma };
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
      ['app_1', 'us', LISTINGS, draft],
      ['app_1', 'gb', LISTINGS, draft],
    ]);
    expect(metadata.listingsOf).toHaveBeenCalledTimes(1);
    expect(metadata.listingsOf).toHaveBeenCalledWith(
      'app_1',
      expect.anything(),
      ['us', 'gb'],
    );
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
      expect.any(Error),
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

  describe('a stored action an unread subtitle holds', () => {
    const coverageRow = (
      subtitle: ActionCoverageRow['fields'][number],
    ): ActionCoverageRow => ({
      keywordId: 'kw_1',
      text: 'sleep sounds',
      bucket: null,
      uncovered: false,
      fields: [{ field: 'title', covered: false }, subtitle],
    });
    const unreadRow = coverageRow({
      field: 'subtitle',
      covered: false,
      unread: true,
    });
    const storedAdd = {
      fingerprint: 'fp_add',
      rule: 'keyword.add_uncovered',
      appId: 'app_1',
      country: 'us',
      keywordId: 'kw_1',
      evidence: detectedAction('keyword.add_uncovered').evidence,
    };
    const unreadHome = actionContext([
      contextApp({
        trackedKeywords: [
          trackedKeyword({ keywordId: 'kw_1', text: 'sleep sounds' }),
        ],
        coverage: [unreadRow],
        subtitleUnread: true,
      }),
    ]);
    const previewDraft = (drafted: Partial<ActionsMetadataAudit>) => {
      const { service, metadata, prisma } = build(unreadHome, [storedAdd]);
      metadata.auditForActions.mockResolvedValue({
        ...audit,
        store: Store.APP_STORE,
        ...drafted,
      });
      return {
        prisma,
        preview: service.preview(
          {
            appId: 'app_1',
            countries: ['us'],
            draft: {
              texts: { subtitle: 'Sleep Sounds Protein Recipes' },
              localization: null,
            },
          },
          dailyBudget(),
          NOW,
        ),
      };
    };

    it('resolves it once the draft fills the subtitle with its keyword', async () => {
      const { prisma, preview } = previewDraft({
        coverage: [coverageRow({ field: 'subtitle', covered: true })],
      });

      expect(
        (await preview).resolves.map((action) => action.fingerprint),
      ).toEqual(['fp_add']);
      expect(prisma.actionItem.findMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            appId: 'app_1',
            rule: {
              in: [
                'keyword.add_uncovered',
                'keyword.push_to_top10',
                'metadata.fix_lint',
              ],
            },
            status: { in: ['OPEN', 'SNOOZED'] },
          },
        }),
      );
    });

    it('never credits the draft with a stored action the live listing already settles', async () => {
      const titled = coverageRow({ field: 'subtitle', covered: false });
      titled.fields[0] = { field: 'title', covered: true };
      const { service, metadata } = build(
        actionContext([
          contextApp({
            trackedKeywords: [
              trackedKeyword({ keywordId: 'kw_1', text: 'sleep sounds' }),
            ],
            coverage: [titled],
          }),
        ]),
        [storedAdd],
      );
      metadata.auditForActions.mockResolvedValue({
        ...audit,
        store: Store.APP_STORE,
        coverage: [titled],
      });

      const preview = await service.preview(
        {
          appId: 'app_1',
          countries: ['us'],
          draft: { texts: { subtitle: 'Sleep Sounds' }, localization: null },
        },
        dailyBudget(),
        NOW,
      );

      expect(preview.resolves).toEqual([]);
    });

    it('keeps holding it while the draft leaves the subtitle unread', async () => {
      const { preview } = previewDraft({
        coverage: [unreadRow],
        subtitleUnread: true,
      });

      expect((await preview).resolves).toEqual([]);
    });
  });
});
