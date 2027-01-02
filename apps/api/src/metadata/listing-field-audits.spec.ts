import { Store } from '@prisma/client';
import {
  lintContextOf,
  listingFieldAudits,
  ListingFieldTexts,
  liveFieldAudits,
} from './listing-field-audits';

const texts = (
  overrides: Partial<ListingFieldTexts> = {},
): ListingFieldTexts => ({
  title: 'Focus Timer',
  subtitle: 'Daily goals',
  summary: null,
  description: 'Plan your day.',
  keywordField: '',
  ...overrides,
});

const auditOf = (store: Store, overrides: Partial<ListingFieldTexts> = {}) => {
  const fieldTexts = texts(overrides);
  return listingFieldAudits(
    store,
    fieldTexts,
    lintContextOf(fieldTexts, {
      appName: 'Focus Timer',
      competitorNames: [],
      trackedKeywords: [],
    }),
  );
};

describe('listingFieldAudits on the App Store', () => {
  it('lints title, subtitle and description and counts code points', () => {
    const fields = auditOf(Store.APP_STORE, { title: 'Focus ⏱ Timer' });

    expect(fields.map((field) => field.field)).toEqual([
      'title',
      'subtitle',
      'description',
    ]);
    expect(fields[0]).toMatchObject({
      value: 'Focus ⏱ Timer',
      chars: 13,
      limit: 30,
      indexed: true,
    });
  });

  it('marks the subtitle that was not read, and only that field', () => {
    const unreadOf = (subtitleUnread: boolean) =>
      auditOf(Store.APP_STORE, { subtitle: null, subtitleUnread })
        .filter((field) => field.unread !== undefined)
        .map(({ field, unread }) => [field, unread]);

    expect(unreadOf(true)).toEqual([['subtitle', true]]);
    expect(unreadOf(false)).toEqual([]);
  });

  it('adds the keyword field only when it holds text', () => {
    expect(
      auditOf(Store.APP_STORE).some((field) => field.field === 'keywordField'),
    ).toBe(false);

    const field = auditOf(Store.APP_STORE, {
      keywordField: 'planner,goals',
    }).find((entry) => entry.field === 'keywordField');

    expect(field).toMatchObject({
      value: 'planner,goals',
      chars: 13,
      limit: 100,
      indexed: true,
    });
    expect(field?.issues.map((issue) => issue.rule)).toContain(
      'under-utilized',
    );
  });

  it('flags a keyword field word that repeats the title', () => {
    const field = auditOf(Store.APP_STORE, {
      keywordField: 'focus,planner',
    }).find((entry) => entry.field === 'keywordField');

    expect(field?.issues.map((issue) => issue.rule)).toContain(
      'repeats-title-word',
    );
  });

  it('marks the description as not indexed', () => {
    const description = auditOf(Store.APP_STORE).find(
      (field) => field.field === 'description',
    );

    expect(description).toMatchObject({ limit: 4000, indexed: false });
  });
});

describe('listingFieldAudits on Google Play', () => {
  it('lints title, short description and description', () => {
    const fields = auditOf(Store.GOOGLE_PLAY, { summary: 'Plan your focus' });

    expect(fields.map((field) => field.field)).toEqual([
      'title',
      'shortDescription',
      'description',
    ]);
    expect(fields[1]).toMatchObject({ value: 'Plan your focus', limit: 80 });
    expect(fields[2]).toMatchObject({ limit: 4000, indexed: true });
  });

  it('reads no policy term in a title that is the name of the app', () => {
    const fieldTexts = texts({ title: 'Free Fire', subtitle: null });
    const policyTermsOf = (ownNames?: string[]) =>
      listingFieldAudits(
        Store.GOOGLE_PLAY,
        fieldTexts,
        lintContextOf(fieldTexts, {
          appName: 'Free Fire',
          competitorNames: [],
          trackedKeywords: [],
          ...(ownNames ? { ownNames } : {}),
        }),
      )
        .find((field) => field.field === 'title')
        ?.issues.filter((issue) => issue.rule === 'policy-term');

    expect(policyTermsOf(['com', 'freefireth'])).toEqual([]);
    expect(policyTermsOf()).toHaveLength(1);
  });

  it('never answers a subtitle or keyword field', () => {
    const fields = auditOf(Store.GOOGLE_PLAY, { keywordField: 'timer,focus' });

    expect(
      fields.some(
        (field) => field.field === 'subtitle' || field.field === 'keywordField',
      ),
    ).toBe(false);
  });
});

describe('lintContextOf', () => {
  it('reads title and subtitle words, brand tokens, competitor names and tracked keywords', () => {
    expect(
      lintContextOf(
        { title: 'Focus Timer', subtitle: 'Daily goals' },
        {
          appName: 'Focus Timer',
          competitorNames: ['Forest'],
          trackedKeywords: ['habit tracker'],
        },
      ),
    ).toEqual({
      titleWords: ['focus', 'timer'],
      subtitleWords: ['daily', 'goals'],
      brandTokens: ['focus', 'timer'],
      competitorNames: ['Forest'],
      trackedKeywords: ['habit tracker'],
      ownNames: [],
      languages: [],
    });
  });

  it('carries the names of the app', () => {
    expect(
      lintContextOf(texts({ title: 'Free Fire' }), {
        appName: 'Free Fire',
        competitorNames: [],
        trackedKeywords: [],
        ownNames: ['com', 'freefireth'],
      }).ownNames,
    ).toEqual(['com', 'freefireth']);
  });

  it('reads no words from a missing subtitle or app name', () => {
    expect(
      lintContextOf(
        { title: '', subtitle: null },
        { appName: null, competitorNames: [], trackedKeywords: [] },
      ),
    ).toMatchObject({ titleWords: [], subtitleWords: [], brandTokens: [] });
  });
});

describe('liveFieldAudits', () => {
  const liveOf = (store: Store, overrides: Partial<ListingFieldTexts>) =>
    liveFieldAudits(store, auditOf(store, overrides));
  const rulesOf = (fields: ReturnType<typeof liveOf>) =>
    fields.flatMap(({ field, issues }) =>
      issues.map(({ rule, severity }) => `${field} ${severity} ${rule}`),
    );

  it('reads a Google Play text over the limit as an automatic translation', () => {
    const fields = liveOf(Store.GOOGLE_PLAY, {
      title: 'Best Timer',
      summary: 'a'.repeat(107),
    });

    expect(
      fields.find(({ field }) => field === 'shortDescription')?.issues,
    ).toEqual([
      {
        rule: 'store-translation',
        severity: 'info',
        message:
          'Google Play shows 107 characters here and lets you save only 80, so this text is an automatic translation. Add your own translation in Play Console to replace it.',
      },
    ]);
    expect(rulesOf(fields)).toContain('title error policy-term');
  });

  it.each([
    ['short description', { summary: 'a'.repeat(95) }],
    ['description', { description: 'a'.repeat(4001) }],
  ])('keeps every title error beside a translated %s', (_, translated) => {
    const titleErrorsOf = (overrides: Partial<ListingFieldTexts>) =>
      rulesOf(liveOf(Store.GOOGLE_PLAY, { title, ...overrides })).filter(
        (rule) => rule.startsWith('title error'),
      );
    const title = 'Best Timer \u23F1 for Deep Work and Study';

    expect(titleErrorsOf(translated)).toEqual([
      'title error over-limit',
      'title error policy-term',
      'title error emoji',
    ]);
    expect(titleErrorsOf(translated)).toEqual(titleErrorsOf({}));
  });

  it('reads only the length of a translated text as the translation', () => {
    const fields = liveOf(Store.GOOGLE_PLAY, {
      summary: `Download now ${'a'.repeat(95)}`,
    });

    expect(rulesOf(fields)).toContain(
      'shortDescription info store-translation',
    );
    expect(rulesOf(fields)).toContain('shortDescription error policy-term');
    expect(rulesOf(fields)).not.toContain('shortDescription error over-limit');
  });

  it('keeps the errors of a Google Play listing within its limits', () => {
    expect(
      rulesOf(
        liveOf(Store.GOOGLE_PLAY, {
          title: 'Best Timer',
          summary: 'a'.repeat(80),
        }),
      ),
    ).toContain('title error policy-term');
  });

  it('keeps a Google Play title over the limit as an error', () => {
    expect(
      rulesOf(
        liveOf(Store.GOOGLE_PLAY, { title: 'a'.repeat(31), summary: 'Plan' }),
      ),
    ).toContain('title error over-limit');
  });

  it('keeps every App Store error', () => {
    expect(
      rulesOf(liveOf(Store.APP_STORE, { description: 'a'.repeat(4001) })),
    ).toContain('description error over-limit');
  });
});
