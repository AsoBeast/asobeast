import { Store } from '@prisma/client';
import { TrackedKeywordItem } from '@asobeast/shared';
import { ListingTexts } from '../apps/listing-texts';
import { ListingDraftTexts, withDraft } from '../metadata/draft-coverage';
import { CoverageSources } from '../metadata/keyword-coverage-judge';
import { marketPlacements } from '../metadata/keyword-placements';
import {
  buildListingAudit,
  ListingAuditInputs,
} from '../metadata/listing-audit-builder';
import { fieldPhrases } from '../metadata/listing-surfaces';
import { ActionContext } from './action-context';
import { ActionMarketMetadata } from './action-market-metadata';
import { previewActions, withDraftedMarket } from './action-preview';
import {
  actionContext,
  contextApp,
  marketEntry,
  ruleSampleContext,
  trackedKeyword,
} from './rules/rule-context.fixture';

const NOW = new Date('2026-12-08T12:00:00Z');
const app = {
  store: Store.GOOGLE_PLAY,
  country: 'us',
  defaultLocalization: null,
};

const listing = (overrides: Partial<ListingTexts> = {}): ListingTexts => ({
  id: 'snap',
  title: 'Snap Studio',
  subtitle: null,
  summary: 'Quick filters for every picture.',
  description: 'Snap Studio keeps your pictures tidy.',
  ...overrides,
});

const qualifying = (
  text: string,
  country = 'us',
  keywordId = `kw_${text}_${country}`,
): TrackedKeywordItem =>
  trackedKeyword({
    keywordId,
    text,
    country,
    opportunity: 60,
    volume: 40,
    relevance: 80,
  });

const sourcesOf = (
  listings: Record<string, ListingTexts>,
): CoverageSources => ({
  listings: new Map(Object.entries(listings)),
  localized: new Map(),
  keywordFields: fieldPhrases([]),
  importedFields: new Set(),
});

const marketOf = (
  country: string,
  sources: CoverageSources,
  active: TrackedKeywordItem[],
): ActionMarketMetadata => {
  const inputs: ListingAuditInputs = {
    app,
    appName: 'Snap Studio',
    market: country,
    localization: null,
    active: active.filter((item) => item.country === country),
    competitorNames: [],
    ownNames: [],
    sources,
    view: sources.listings.get(country),
    editedFields: new Set(),
  };
  const built = buildListingAudit(inputs);
  return {
    country,
    coverage: built.coverage,
    fields: built.fields,
    placements: marketPlacements(inputs, built, active),
    subtitleUnread: false,
  };
};

const contextOf = (
  sources: CoverageSources,
  active: TrackedKeywordItem[],
): ActionContext => {
  const home = marketOf('us', sources, active);
  const others = [...sources.listings.keys()]
    .filter((country) => country !== 'us')
    .map((country) => marketOf(country, sources, active));
  return actionContext([
    contextApp({
      store: 'GOOGLE_PLAY',
      name: 'Snap Studio',
      trackedKeywords: active,
      coverage: home.coverage,
      metadataFields: home.fields,
      placements: home.placements,
      marketMetadata: others,
    }),
  ]);
};

const drafted = (
  baseline: ActionContext,
  {
    sources,
    active,
  }: { sources: CoverageSources; active: TrackedKeywordItem[] },
  country: string,
  draft: ListingDraftTexts,
): ActionContext =>
  withDraftedMarket(
    baseline,
    'app_1',
    marketOf(
      country,
      withDraft(sources, app, { store: Store.GOOGLE_PLAY, country }, draft),
      active,
    ),
  );

describe('previewActions', () => {
  it('a draft that covers an uncovered keyword resolves its add action', () => {
    const sources = sourcesOf({ us: listing() });
    const active = [qualifying('photo editor')];
    const baseline = contextOf(sources, active);

    const preview = previewActions(
      baseline,
      drafted(baseline, { sources, active }, 'us', {
        description: 'Snap Studio is a photo editor for every picture.',
      }),
      NOW,
    );

    expect(preview.resolves.map((action) => action.rule)).toEqual([
      'keyword.add_uncovered',
    ]);
    expect(preview.resolves[0].keywordId).toBe('kw_photo editor_us');
    expect(preview.opens).toEqual([]);
    expect(preview.held).toEqual([]);
  });

  it('a draft that breaks a field opens a lint action', () => {
    const sources = sourcesOf({ us: listing() });
    const baseline = contextOf(sources, []);

    const preview = previewActions(
      baseline,
      drafted(baseline, { sources, active: [] }, 'us', {
        title: 'Snap Studio Photo Editor Filters',
      }),
      NOW,
    );

    expect(
      preview.opens.map(({ rule, discriminator }) => ({ rule, discriminator })),
    ).toEqual([{ rule: 'metadata.fix_lint', discriminator: 'title' }]);
    expect(preview.resolves).toEqual([]);
  });

  it('an action held before the draft and live after it opens', () => {
    const sources = sourcesOf({ us: listing() });
    const held = { ...qualifying('photo editor'), scoreOutdated: true };
    const baseline = contextOf(sources, [held]);
    const live = contextOf(sources, [qualifying('photo editor')]);

    const preview = previewActions(baseline, live, NOW);

    expect(preview.opens.map((action) => action.keywordId)).toEqual([
      'kw_photo editor_us',
    ]);
    expect(preview.resolves).toEqual([]);
  });

  it('an action held before the draft that the draft covers resolves', () => {
    const sources = sourcesOf({ us: listing() });
    const held = { ...qualifying('photo editor'), scoreOutdated: true };
    const baseline = contextOf(sources, [held]);

    const preview = previewActions(
      baseline,
      drafted(baseline, { sources, active: [held] }, 'us', {
        description: 'Snap Studio is a photo editor for every picture.',
      }),
      NOW,
    );

    expect(
      preview.resolves.map((action) => [action.keywordId, action.withheld]),
    ).toEqual([['kw_photo editor_us', true]]);
  });

  it('a draft never resolves an action of an app the store no longer lists', () => {
    const sources = sourcesOf({ us: listing() });
    const active = [qualifying('photo editor')];
    const listed = contextOf(sources, active);
    const baseline = {
      ...listed,
      apps: listed.apps.map((app) => ({ ...app, delisted: true })),
    };

    const preview = previewActions(
      baseline,
      drafted(baseline, { sources, active }, 'us', {
        description: 'Snap Studio is a photo editor for every picture.',
      }),
      NOW,
    );

    expect(preview).toEqual({ resolves: [], opens: [], held: [] });
  });

  it('an unchanged draft changes nothing', () => {
    const sources = sourcesOf({ us: listing() });
    const active = [qualifying('photo editor')];
    const baseline = contextOf(sources, active);

    expect(
      previewActions(
        baseline,
        drafted(baseline, { sources, active }, 'us', {}),
        NOW,
      ),
    ).toEqual({ resolves: [], opens: [], held: [] });
  });

  it('a draft in another market leaves the home market alone', () => {
    const sources = sourcesOf({
      us: listing(),
      gb: listing({ id: 'snap_gb' }),
    });
    const active = [
      qualifying('photo editor'),
      qualifying('photo editor', 'gb'),
    ];
    const baseline = contextOf(sources, active);

    const preview = previewActions(
      baseline,
      drafted(baseline, { sources, active }, 'gb', {
        description: 'Snap Studio is a photo editor for every picture.',
      }),
      NOW,
    );

    expect(preview.resolves.map((action) => action.country)).toEqual(['gb']);
    expect(preview.opens).toEqual([]);
  });

  it('withDraftedMarket shares everything it does not replace', () => {
    const sources = sourcesOf({ us: listing() });
    const active = [qualifying('photo editor')];
    const baseline = contextOf(sources, active);

    const next = drafted(baseline, { sources, active }, 'us', {
      description: 'photo editor',
    });

    expect(next.apps[0].rankingDaysByKeyword).toBe(
      baseline.apps[0].rankingDaysByKeyword,
    );
    expect(next.apps[0].trackedKeywords).toBe(baseline.apps[0].trackedKeywords);
    expect(next.apps[0].metadataFields).not.toBe(
      baseline.apps[0].metadataFields,
    );
  });

  it('a draft resolves listing advice an unread subtitle holds only once it fills the subtitle', () => {
    const SAMPLE_DATE = new Date('2026-07-30T03:00:00.000Z');
    const sample = ruleSampleContext();
    const baseline: ActionContext = {
      ...sample,
      apps: sample.apps.map((entry) => ({
        ...entry,
        subtitleUnread: true,
        metadataFields: [
          ...entry.metadataFields,
          {
            field: 'subtitle',
            value: 'Track every habit daily, track every habit',
            chars: 42,
            limit: 30,
            indexed: true,
            issues: [
              {
                rule: 'over-limit',
                severity: 'error',
                message: 'Exceeds the 30 character limit (42).',
              },
            ],
          },
        ],
      })),
    };
    const [home] = baseline.apps;
    const resolvedLint = (subtitleUnread: boolean) =>
      previewActions(
        baseline,
        withDraftedMarket(
          baseline,
          home.id,
          marketEntry('us', {
            coverage: home.coverage,
            fields: [],
            placements: home.placements,
            subtitleUnread,
          }),
        ),
        SAMPLE_DATE,
      ).resolves.filter((action) => action.rule === 'metadata.fix_lint');

    const fields = (subtitleUnread: boolean) =>
      resolvedLint(subtitleUnread)
        .map((action) => action.discriminator)
        .sort();

    expect(fields(true)).toEqual(['title']);
    expect(fields(false)).toEqual(['subtitle', 'title']);
  });

  it('a draft never resolves an action a search change holds', () => {
    const SAMPLE_DATE = new Date('2026-07-30T03:00:00.000Z');
    const withChange = (context: ActionContext): ActionContext => ({
      ...context,
      searchRevisionChanges: new Map([
        ['APP_STORE', [new Date('2026-07-28T00:00:00.000Z')]],
      ]),
    });
    const outOfTheBand = (context: ActionContext): ActionContext => ({
      ...context,
      apps: context.apps.map((sample) => ({
        ...sample,
        rankingDaysByKeyword: new Map(
          [...sample.rankingDaysByKeyword].map(([id, days]) => [
            id,
            id === 'kw_push'
              ? days.map((day) => ({ ...day, position: 45 }))
              : days,
          ]),
        ),
      })),
    });
    const resolvedRules = (baseline: ActionContext) =>
      previewActions(
        baseline,
        outOfTheBand(baseline),
        SAMPLE_DATE,
      ).resolves.map((action) => action.rule);

    expect(resolvedRules(ruleSampleContext())).toContain(
      'keyword.push_to_top10',
    );
    expect(resolvedRules(withChange(ruleSampleContext()))).not.toContain(
      'keyword.push_to_top10',
    );
  });
});
