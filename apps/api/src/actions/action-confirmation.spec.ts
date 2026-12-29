import type {
  ActionRule,
  LintSeverity,
  MetadataField,
  MetadataFieldAudit,
} from '@asobeast/shared';
import type { ActionContextApp } from './action-context';
import { showsFixed } from './action-confirmation';
import { EventFacts, NO_EVENT_FACTS } from './action-event-facts';
import {
  contextApp,
  marketEntry,
  trackedKeyword,
} from './rules/rule-context.fixture';
import { dateDaysAgo } from './rules/window';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const fixed = (
  rule: ActionRule,
  app: Partial<ActionContextApp>,
  {
    facts = {},
    country = 'us',
  }: { facts?: Partial<EventFacts>; country?: string } = {},
): boolean =>
  showsFixed(
    contextApp(app),
    {
      appId: 'app_1',
      rule,
      country,
      keywordId: 'kw_1',
      facts: { ...NO_EVENT_FACTS, ...facts },
    },
    NOW,
  );

const checked = (
  ...checks: [daysAgo: number, position: number | null][]
): Partial<ActionContextApp> => ({
  trackedKeywords: [trackedKeyword({ keywordId: 'kw_1' })],
  rankingDaysByKeyword: new Map([
    [
      'kw_1',
      checks.map(([daysAgo, position]) => ({
        date: dateDaysAgo(NOW, daysAgo),
        position,
        depth: 200,
      })),
    ],
  ]),
});

const coverageRow = (
  overrides: Partial<ActionContextApp['coverage'][number]>,
): ActionContextApp['coverage'][number] =>
  ({
    keywordId: 'kw_1',
    text: 'budget planner',
    uncovered: false,
    fields: [],
    ...overrides,
  }) as ActionContextApp['coverage'][number];

describe('showsFixed', () => {
  describe('keyword.push_to_top10', () => {
    const rule = 'keyword.push_to_top10';

    it.each([
      ['reached the top 10', checked([1, 14], [0, 10]), true],
      ['was last checked in the top 10 the day before', checked([1, 9]), true],
      ['fell out of the band', checked([1, 14], [0, 45]), false],
      ['left the ranks', checked([1, 14], [0, null]), false],
      ['was not checked for two days', checked([2, 8]), false],
      ['was never checked', checked(), false],
    ])('reads a keyword that %s', (_name, app, expected) => {
      expect(fixed(rule, app)).toBe(expected);
    });

    it('takes the advised words in the subtitle as the fix', () => {
      const held = (field: 'subtitle' | 'keywordField') =>
        fixed(rule, {
          ...checked([0, 14]),
          coverage: [coverageRow({ fields: [{ field, covered: true }] })],
        });

      expect(held('subtitle')).toBe(true);
      expect(held('keywordField')).toBe(false);
    });

    it('never takes words split over the keyword field as the fix', () => {
      const split = (
        overrides: Partial<ActionContextApp['coverage'][number]>,
      ) =>
        fixed(rule, {
          ...checked([0, 14]),
          coverage: [coverageRow(overrides)],
        });

      expect(split({ wordsSplit: true })).toBe(false);
      expect(split({ wordsSplit: true, strongSplit: true })).toBe(true);
    });
  });

  describe('keyword.defend', () => {
    const rule = 'keyword.defend';

    it.each([
      ['back at its position', 4, 4, true],
      ['still under its position', 4, 5, false],
      ['out of the ranks', 4, null, false],
      ['in the top 10 without a stored position', null, 10, true],
      ['under the top 10 without a stored position', null, 11, false],
    ])('reads a keyword %s', (_name, previousPosition, position, expected) => {
      expect(
        fixed(rule, checked([0, position]), { facts: { previousPosition } }),
      ).toBe(expected);
    });
  });

  describe('keyword.add_uncovered', () => {
    const rule = 'keyword.add_uncovered';

    it('needs the listing to hold the keyword', () => {
      expect(fixed(rule, { coverage: [coverageRow({})] })).toBe(true);
      expect(
        fixed(rule, { coverage: [coverageRow({ uncovered: true })] }),
      ).toBe(false);
      expect(
        fixed(rule, {
          coverage: [coverageRow({ uncovered: true, otherSpelling: true })],
        }),
      ).toBe(true);
      expect(fixed(rule, { coverage: [] })).toBe(false);
    });

    it('reads the listing of its own market', () => {
      const app = {
        coverage: [coverageRow({})],
        marketMetadata: [
          marketEntry('de', { coverage: [coverageRow({ uncovered: true })] }),
        ],
      };

      expect(fixed(rule, app, { country: 'de' })).toBe(false);
      expect(fixed(rule, app)).toBe(true);
    });
  });

  describe('reviews.reply_negative', () => {
    const rule = 'reviews.reply_negative';
    const facts = { sampleReviewIds: ['r1', 'r2'] };

    it.each([
      ['every named review has a reply', ['r1', 'r2'], true],
      ['one still waits', ['r1'], false],
      ['only another review has a reply', ['r3'], false],
      ['none has a reply', [], false],
    ])('when %s', (_name, replied, expected) => {
      expect(
        fixed(rule, { repliedNamedReviews: new Set(replied) }, { facts }),
      ).toBe(expected);
    });

    it('needs the reviews it named', () => {
      expect(fixed(rule, { repliedNamedReviews: new Set(['r1']) })).toBe(false);
    });
  });

  describe('metadata.fix_lint', () => {
    const rule = 'metadata.fix_lint';
    const audited = (
      field: MetadataField,
      ...issues: [rule: string, severity: LintSeverity][]
    ): MetadataFieldAudit => ({
      field,
      value: 'Text',
      chars: 95,
      limit: 80,
      indexed: true,
      issues: issues.map(([issue, severity]) => ({
        rule: issue,
        severity,
        message: issue,
      })),
    });
    const translated = audited('shortDescription', [
      'store-translation',
      'info',
    ]);
    const lintFixed = (
      lintField: MetadataField | null,
      ...metadataFields: MetadataFieldAudit[]
    ) =>
      showsFixed(
        contextApp({ metadataFields }),
        { appId: 'app_1', rule, country: 'us', keywordId: null, lintField },
        NOW,
      );

    it('needs the field to show no error', () => {
      const warned = audited('title', ['keyword-stuffing', 'warn']);
      const broken = audited('title', ['policy-term', 'error']);

      expect(lintFixed('title', warned)).toBe(true);
      expect(lintFixed('title', broken)).toBe(false);
    });

    it('never reads a translation the store shows as the fix', () => {
      expect(lintFixed('shortDescription', translated)).toBe(false);
      expect(lintFixed('title', audited('title'), translated)).toBe(true);
    });

    it('takes a field the listing no longer has as fixed', () => {
      expect(lintFixed('keywordField', audited('title'))).toBe(true);
    });

    it('needs every field to be clean when the field is unknown', () => {
      expect(lintFixed(null, audited('title'))).toBe(true);
      expect(lintFixed(null, audited('title'), translated)).toBe(false);
    });
  });

  describe('audit.fix_factor', () => {
    const factorFixed = (
      factorId: string | null,
      app: Partial<ActionContextApp>,
    ) =>
      showsFixed(
        contextApp(app),
        {
          appId: 'app_1',
          rule: 'audit.fix_factor',
          country: 'us',
          keywordId: null,
          evidence: factorId && { rule: 'audit.fix_factor', factorId },
        },
        NOW,
      );

    it.each(['subtitle', null])(
      'never takes a subtitle that was not read as the fix of factor %s',
      (factorId) => {
        expect(factorFixed(factorId, { subtitleUnread: true })).toBe(false);
        expect(factorFixed(factorId, { subtitleUnread: false })).toBe(true);
      },
    );

    it('leaves the other factors to the audit', () => {
      expect(factorFixed('title', { subtitleUnread: true })).toBe(true);
    });
  });

  it('never reads a theme that went quiet as fixed', () => {
    expect(fixed('reviews.investigate_theme', {})).toBe(false);
  });

  it('leaves every other rule to its own detection', () => {
    expect(fixed('listing.ship_update', {})).toBe(true);
  });
});
