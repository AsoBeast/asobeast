import { Logger } from '@nestjs/common';
import { Store } from '@prisma/client';
import type {
  ActionEvidence,
  ActionStatus,
  CoveragePreviewResult,
  KeywordAddUncoveredEvidence,
} from '@asobeast/shared';
import { DailyBudgetService } from '../jobs/daily-budget.service';
import { CoveragePreviewService } from '../metadata/coverage-preview.service';
import { PrismaService } from '../prisma/prisma.service';
import { ActionPreview, PreviewedAction } from './action-preview';
import {
  ActionPreviewService,
  ActionPreviewUnavailableError,
} from './action-preview.service';
import { DraftActionsService } from './draft-actions.service';
import { dailyBudget } from './rules/rule-context.fixture';

const coverage: CoveragePreviewResult = {
  appId: 'app_1',
  store: Store.GOOGLE_PLAY,
  country: 'us',
  markets: ['us'],
  waitingMarkets: [],
  fields: [],
  keywords: [],
  wastedWords: [],
  counts: { lost: 0, gained: 0, kept: 0, missing: 0 },
};

const uncovered: KeywordAddUncoveredEvidence = {
  rule: 'keyword.add_uncovered',
  opportunity: 66,
  traffic: 6,
  difficulty: 4,
  volume: 62,
  relevance: 80,
  latestPosition: null,
  indexedFields: ['title', 'shortDescription', 'description'],
  uncoveredFields: ['title', 'shortDescription', 'description'],
  keywordFieldCharsFree: null,
  scoreProvenance: null,
  placements: [
    {
      field: 'description',
      words: 'photo editor',
      needs: 13,
      free: 3000,
      room: true,
    },
  ],
};

const previewed = (
  rule: PreviewedAction['rule'],
  evidence: ActionEvidence,
  overrides: Partial<PreviewedAction> = {},
): PreviewedAction => ({
  rule,
  fingerprint: `fp_${rule}`,
  appId: 'app_1',
  country: 'us',
  keywordId: null,
  discriminator: null,
  withheld: false,
  evidence,
  ...overrides,
});

const addAction = previewed('keyword.add_uncovered', uncovered, {
  keywordId: 'kw_photo',
});

const lintAction = previewed(
  'metadata.fix_lint',
  {
    rule: 'metadata.fix_lint',
    field: 'title',
    chars: 35,
    limit: 30,
    issues: [],
  },
  { discriminator: 'title' },
);

const EMPTY: ActionPreview = { resolves: [], opens: [], held: [] };

const storedAction = (
  id: string,
  fingerprint: string,
  status: ActionStatus,
  snoozedUntil: Date | null = null,
) => ({
  id,
  fingerprint,
  status,
  lastSeenAt: new Date('2026-12-01T00:00:00Z'),
  closedAt: status === 'OPEN' ? null : new Date('2026-12-01T00:00:00Z'),
  verifiedAt: null,
  snoozedUntil,
  reopenCount: 0,
});

const build = (
  preview: ActionPreview | Error = EMPTY,
  result: CoveragePreviewResult = coverage,
  stored = [storedAction('act_1', addAction.fingerprint, 'OPEN')],
) => {
  const prisma = {
    actionItem: {
      findMany: jest.fn().mockResolvedValue(stored),
    },
    keyword: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'kw_photo', text: 'photo editor' }]),
    },
  };
  const coverageService = { preview: jest.fn().mockResolvedValue(result) };
  const previews = {
    preview:
      preview instanceof Error
        ? jest.fn().mockRejectedValue(preview)
        : jest.fn().mockResolvedValue(preview),
  };
  const budget = dailyBudget();
  const budgets = { estimate: jest.fn().mockResolvedValue(budget) };
  const service = new DraftActionsService(
    prisma as unknown as PrismaService,
    coverageService as unknown as CoveragePreviewService,
    previews as unknown as ActionPreviewService,
    budgets as unknown as DailyBudgetService,
  );
  return { service, prisma, previews, budget };
};

describe('DraftActionsService', () => {
  afterEach(() => jest.restoreAllMocks());

  it('lists the add action a draft resolves', async () => {
    const { service } = build({ ...EMPTY, resolves: [addAction] });

    const result = await service.preview('app_1', {
      description: 'Snap Studio is a photo editor.',
    });

    expect(result.actions).toEqual({
      resolves: [
        {
          rule: 'keyword.add_uncovered',
          country: 'us',
          actionId: 'act_1',
          keyword: 'photo editor',
          field: 'description',
        },
      ],
      opens: [],
      held: [],
    });
  });

  it('names the first placement with room, as the workbench link does', async () => {
    const roomless = previewed(
      'keyword.add_uncovered',
      {
        ...uncovered,
        placements: [
          {
            field: 'shortDescription',
            words: 'photo editor',
            needs: 13,
            free: 2,
            room: false,
          },
          ...(uncovered.placements ?? []),
        ],
      },
      { keywordId: 'kw_photo' },
    );
    const { service } = build({ ...EMPTY, held: [roomless] });

    const result = await service.preview('app_1', { title: 'Snap Studio' });

    expect(result.actions?.held[0]?.field).toBe('description');
  });

  it.each(['resolves', 'opens', 'held'] as const)(
    'marks a possible brand in the %s list',
    async (list) => {
      const asked = previewed(
        'keyword.add_uncovered',
        { ...uncovered, placements: undefined, blockedBy: ['possible-brand'] },
        { keywordId: 'kw_photo', withheld: list === 'held' },
      );
      const { service } = build(
        { ...EMPTY, [list]: [asked] },
        coverage,
        list === 'opens' ? [] : undefined,
      );

      const result = await service.preview('app_1', { title: 'Snap Studio' });

      expect(result.actions?.[list]).toEqual([
        {
          rule: 'keyword.add_uncovered',
          country: 'us',
          actionId: list === 'opens' ? null : 'act_1',
          keyword: 'photo editor',
          field: null,
          possibleBrand: true,
        },
      ]);
    },
  );

  it('lists the lint action a draft opens', async () => {
    const { service } = build({ ...EMPTY, opens: [lintAction] });

    const result = await service.preview('app_1', {
      title: 'Snap Studio Photo Editor Filters X',
    });

    expect(result.actions?.opens).toEqual([
      {
        rule: 'metadata.fix_lint',
        country: 'us',
        actionId: null,
        keyword: null,
        field: 'title',
      },
    ]);
  });

  it('leaves out an opening a dismissed action keeps closed', async () => {
    const { service } = build({ ...EMPTY, opens: [lintAction] }, coverage, [
      storedAction('act_9', lintAction.fingerprint, 'DISMISSED'),
    ]);

    const result = await service.preview('app_1', {
      title: 'Snap Studio Photo Editor Filters X',
    });

    expect(result.actions?.opens).toEqual([]);
  });

  it('names a resolved action a draft opens again', async () => {
    const { service } = build({ ...EMPTY, opens: [lintAction] }, coverage, [
      storedAction('act_9', lintAction.fingerprint, 'RESOLVED'),
    ]);

    const result = await service.preview('app_1', {
      title: 'Snap Studio Photo Editor Filters X',
    });

    expect(result.actions?.opens).toEqual([
      expect.objectContaining({ rule: 'metadata.fix_lint', actionId: 'act_9' }),
    ]);
  });

  it('leaves out a resolution a dismissed action keeps closed', async () => {
    const { service } = build({ ...EMPTY, resolves: [addAction] }, coverage, [
      storedAction('act_1', addAction.fingerprint, 'DISMISSED'),
    ]);

    const result = await service.preview('app_1', {
      description: 'Snap Studio is a photo editor.',
    });

    expect(result.actions?.resolves).toEqual([]);
  });

  it('lists a done action the draft would confirm fixed', async () => {
    const { service } = build({ ...EMPTY, resolves: [addAction] }, coverage, [
      storedAction('act_1', addAction.fingerprint, 'DONE'),
    ]);

    const result = await service.preview('app_1', {
      description: 'Snap Studio is a photo editor.',
    });

    expect(result.actions?.resolves).toEqual([
      expect.objectContaining({ actionId: 'act_1' }),
    ]);
  });

  it('holds only an action that is still open or snoozed', async () => {
    const { service } = build({ ...EMPTY, held: [addAction] }, coverage, [
      storedAction('act_1', addAction.fingerprint, 'DISMISSED'),
    ]);

    const result = await service.preview('app_1', { title: 'Snap Studio' });

    expect(result.actions?.held).toEqual([]);
  });

  it('an empty draft returns empty lists without naming anything', async () => {
    const { service, prisma } = build();

    const result = await service.preview('app_1', {});

    expect(result.actions).toEqual(EMPTY);
    expect(prisma.actionItem.findMany).not.toHaveBeenCalled();
    expect(prisma.keyword.findMany).not.toHaveBeenCalled();
  });

  it('looks up no keyword for a lint action', async () => {
    const { service, prisma } = build({ ...EMPTY, opens: [lintAction] });

    await service.preview('app_1', { title: 'Snap Studio' });

    expect(prisma.actionItem.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.keyword.findMany).not.toHaveBeenCalled();
  });

  it('only listing rules are listed', async () => {
    const drop = previewed('rank.investigate_drop', {
      rule: 'rank.investigate_drop',
    } as unknown as ActionEvidence);
    const { service } = build({
      resolves: [drop],
      opens: [drop],
      held: [drop],
    });

    const result = await service.preview('app_1', {});

    expect(result.actions).toEqual(EMPTY);
  });

  it('previews the markets and localization the coverage preview judged', async () => {
    const { service, previews, budget } = build(EMPTY, {
      ...coverage,
      store: Store.APP_STORE,
      country: undefined,
      localization: 'es-MX',
      markets: ['mx', 'us'],
    });

    await service.preview('app_1', {
      localization: 'es-MX',
      title: 'Donde Estoy',
      keywordField: 'mapas,juego',
    });

    expect(previews.preview).toHaveBeenCalledWith(
      {
        appId: 'app_1',
        countries: ['mx', 'us'],
        draft: {
          texts: { title: 'Donde Estoy', keywordField: 'mapas,juego' },
          localization: 'es-MX',
        },
      },
      budget,
      expect.any(Date),
    );
  });

  it('the preview is optional', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const { service } = build(new Error('loader failed'));

    const result = await service.preview('app_1', { title: 'Snap Studio' });

    expect(result).toEqual(coverage);
    expect('actions' in result).toBe(false);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('logs an app the preview cannot load at debug, not as a fault', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const debug = jest.spyOn(Logger.prototype, 'debug').mockImplementation();
    const { service } = build(new ActionPreviewUnavailableError('app_1'));

    const result = await service.preview('app_1', { title: 'Snap Studio' });

    expect(result).toEqual(coverage);
    expect(warn).not.toHaveBeenCalled();
    expect(debug).toHaveBeenCalledTimes(1);
  });

  it('lists a held open action the draft resolves', async () => {
    const held = { ...addAction, withheld: true };
    const { service } = build({ ...EMPTY, resolves: [held] });
    const result = await service.preview('app_1', {
      description: 'Snap Studio is a photo editor.',
    });
    expect(result.actions?.resolves).toEqual([
      expect.objectContaining({ actionId: 'act_1' }),
    ]);
  });

  it('never resolves a held detection that has no stored action', async () => {
    const held = { ...addAction, withheld: true };
    const { service } = build({ ...EMPTY, resolves: [held] }, coverage, []);
    const result = await service.preview('app_1', {
      description: 'Snap Studio is a photo editor.',
    });
    expect(result.actions?.resolves).toEqual([]);
  });

  it('leaves out an opening the stored action already shows as open', async () => {
    const { service } = build({ ...EMPTY, opens: [lintAction] }, coverage, [
      storedAction('act_9', lintAction.fingerprint, 'OPEN'),
    ]);
    const result = await service.preview('app_1', {
      title: 'Snap Studio Photo Editor Filters X',
    });
    expect(result.actions?.opens).toEqual([]);
  });

  it('lists an opening that wakes a snooze that has run out', async () => {
    const { service } = build({ ...EMPTY, opens: [lintAction] }, coverage, [
      storedAction(
        'act_9',
        lintAction.fingerprint,
        'SNOOZED',
        new Date('2026-11-01T00:00:00Z'),
      ),
    ]);
    const result = await service.preview('app_1', {
      title: 'Snap Studio Photo Editor Filters X',
    });
    expect(result.actions?.opens).toEqual([
      expect.objectContaining({ actionId: 'act_9' }),
    ]);
  });

  it('leaves out an opening of an action snoozed into the future', async () => {
    const { service } = build({ ...EMPTY, opens: [lintAction] }, coverage, [
      storedAction(
        'act_9',
        lintAction.fingerprint,
        'SNOOZED',
        new Date('2099-01-01T00:00:00Z'),
      ),
    ]);
    const result = await service.preview('app_1', {
      title: 'Snap Studio Photo Editor Filters X',
    });
    expect(result.actions?.opens).toEqual([]);
  });
});
