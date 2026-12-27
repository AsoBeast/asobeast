import { Store } from '@prisma/client';
import { packKeywordField } from '@asobeast/shared';
import { actionCoverageOf, buildListingAudit } from './listing-audit-builder';
import { inputs, sourcesOf, texts, tracked } from './listing-audit.fixture';

describe('buildListingAudit', () => {
  it('Play: audits title, short description and description with the tracked keywords in the lint context', () => {
    const view = texts({
      title: 'AppName: KeywordA KeywordB',
      summary: 'KeywordA KeywordB utility for organizing daily workflows.',
      description: 'A long description.',
    });

    const built = buildListingAudit(
      inputs(Store.GOOGLE_PLAY, view, {
        active: [tracked('keyworda keywordb')],
      }),
    );

    expect(built.fields.map((field) => field.field)).toEqual([
      'title',
      'shortDescription',
      'description',
    ]);
    const short = built.fields.find(
      (field) => field.field === 'shortDescription',
    );
    expect(short?.issues.map((issue) => issue.rule)).not.toContain(
      'repeats-title-word',
    );
  });

  it('App Store: reads the saved keyword field of the view localization', () => {
    const view = texts({ title: 'Photo Lab', subtitle: 'Filters' });

    const built = buildListingAudit(
      inputs(Store.APP_STORE, view, {
        sources: sourcesOf(view, [
          { localization: 'en-US', phrases: ['retouch', 'collage'] },
        ]),
      }),
    );

    expect(built.fields.map((field) => field.field)).toEqual([
      'title',
      'subtitle',
      'keywordField',
      'description',
    ]);
    expect(
      built.fields.find((field) => field.field === 'keywordField')?.value,
    ).toBe('retouch,collage');
  });

  it('judges each active keyword against its own market', () => {
    const view = texts({ title: 'Photo Lab', summary: 'Edit pictures' });

    const built = buildListingAudit(
      inputs(Store.GOOGLE_PLAY, view, {
        active: [tracked('photo lab'), tracked('collage maker')],
      }),
    );

    expect(
      built.coverage.map(({ text, uncovered, country, listingCountry }) => ({
        text,
        uncovered,
        country,
        listingCountry,
      })),
    ).toEqual([
      {
        text: 'photo lab',
        uncovered: false,
        country: 'us',
        listingCountry: 'us',
      },
      {
        text: 'collage maker',
        uncovered: true,
        country: 'us',
        listingCountry: 'us',
      },
    ]);
  });

  it('suggests a keyword field only on the App Store', () => {
    const view = texts({ title: 'Photo Lab' });
    const active = [tracked('collage maker')];

    expect(
      buildListingAudit(inputs(Store.GOOGLE_PLAY, view, { active }))
        .keywordFieldSuggestion,
    ).toBeNull();
    expect(
      buildListingAudit(inputs(Store.APP_STORE, view, { active }))
        .keywordFieldSuggestion,
    ).not.toBeNull();
  });

  it('suggests words that break no rule once they follow the saved field', () => {
    const saved = ['drucken', 'poster', 'geschenk', 'fotobuch'];
    const view = texts({
      title: 'FreePrints - Gratis Fotoabzüge',
      subtitle: 'Bilder online drucken',
    });
    const auditWith = (phrases: string[]) =>
      buildListingAudit(
        inputs(Store.APP_STORE, view, {
          appName: view.title,
          active: [tracked('fotoabzüge bestellen')],
          sources: sourcesOf(view, [{ localization: 'en-US', phrases }]),
        }),
      );
    const errorsOf = ({ fields }: ReturnType<typeof auditWith>) =>
      fields
        .find(({ field }) => field === 'keywordField')
        ?.issues.filter(({ severity }) => severity === 'error')
        .map(({ rule, offendingText }) => [rule, offendingText]);

    const before = auditWith(saved);
    const added = before.keywordFieldSuggestion?.addedTerms ?? [];
    const after = auditWith(packKeywordField([...saved, ...added]));

    expect(added).toEqual(['bestellen']);
    expect(errorsOf(after)).toEqual(errorsOf(before));
    expect(after.coverage[0].uncovered).toBe(false);
    expect(after.keywordFieldSuggestion?.addedTerms).toEqual([]);
  });

  it('builds the suggestion from the listing on screen', () => {
    const home = texts({ title: 'Photo Lab' });
    const spanish = texts({ title: 'Estudio Collage' });

    const built = buildListingAudit(
      inputs(Store.APP_STORE, spanish, {
        appName: home.title,
        localization: 'es-MX',
        active: [tracked('collage poster')],
        sources: {
          ...sourcesOf(home),
          localized: new Map([
            ['us', [{ localization: 'es-MX', texts: spanish }]],
          ]),
        },
      }),
    );

    expect(built.keywordFieldSuggestion).toMatchObject({
      localization: 'es-MX',
      addedTerms: ['poster'],
    });
  });

  it('returns the lint subject it used', () => {
    const built = buildListingAudit(
      inputs(Store.GOOGLE_PLAY, texts({ title: 'Photo Lab' }), {
        appName: 'Photo Lab',
        competitorNames: ['Snapseed'],
        active: [tracked('photo editor'), tracked('collage maker')],
      }),
    );

    expect(built.lintSubject).toEqual({
      appName: 'Photo Lab',
      competitorNames: ['Snapseed'],
      trackedKeywords: ['photo editor', 'collage maker'],
      ownNames: [],
      languages: [],
    });
  });

  it('judges a Google Play title with the names of the app', () => {
    const view = texts({ title: 'Free Fire', summary: 'Battle with friends' });
    const ownNames = ['Garena', 'com', 'dts', 'freefireth'];
    const policyTerms = (built: ReturnType<typeof buildListingAudit>) =>
      built.fields
        .find((field) => field.field === 'title')
        ?.issues.filter((issue) => issue.rule === 'policy-term');

    const named = buildListingAudit(
      inputs(Store.GOOGLE_PLAY, view, { ownNames }),
    );
    expect(policyTerms(named)).toEqual([]);
    expect(named.lintSubject.ownNames).toEqual(ownNames);
    expect(
      policyTerms(buildListingAudit(inputs(Store.GOOGLE_PLAY, view))),
    ).toHaveLength(1);
  });

  it('keeps the strong split off the public rows and hands it to actions', () => {
    const split = tracked('photo editor');
    const other = { ...tracked('collage maker'), keywordId: 'kw_collage' };
    const built = buildListingAudit(
      inputs(
        Store.APP_STORE,
        texts({ title: 'Photo Lab', subtitle: 'Editor tools' }),
        { active: [split, other] },
      ),
    );

    expect(built.strongSplit).toEqual(new Set([split.keywordId]));
    expect(built.coverage[0]).not.toHaveProperty('strongSplit');
    const rows = actionCoverageOf(built);
    expect(rows[0]).toEqual({ ...built.coverage[0], strongSplit: true });
    expect(rows[1]).toEqual(built.coverage[1]);
  });
});

describe('a keyword the listing holds in another spelling', () => {
  const heldElsewhere = (
    store: Store,
    view: Parameters<typeof texts>[0],
    keyword: string,
    overrides: Partial<ReturnType<typeof inputs>> = {},
  ): boolean => {
    const built = buildListingAudit(
      inputs(store, texts(view), { active: [tracked(keyword)], ...overrides }),
    );
    const [publicRow] = built.coverage;
    const [row] = actionCoverageOf(built);
    expect(publicRow.uncovered).toBe(true);
    expect(publicRow).not.toHaveProperty('otherSpelling');
    return row.otherSpelling === true;
  };

  it.each([
    ['the short description', { summary: 'Kıble pusulası' }, 'kible'],
    ['the title', { title: 'Kıble Bulucu' }, 'kible'],
    ['the description', { description: 'Bul: KIBLE ve ezan' }, 'kıble'],
    ['a phrase of the title', { title: 'Ví điện tử' }, 'vi dien tu'],
  ])('Google Play: finds it in %s', (_name, view, keyword) => {
    expect(heldElsewhere(Store.GOOGLE_PLAY, view, keyword)).toBe(true);
  });

  it('Google Play: never joins the words of a phrase', () => {
    expect(
      heldElsewhere(
        Store.GOOGLE_PLAY,
        { title: 'Banca Lab', summary: 'App móvil' },
        'banca movil',
      ),
    ).toBe(false);
  });

  it('App Store: finds its words across the fields of one localization', () => {
    const view = { title: 'Banca Lab', subtitle: 'Fácil y móvil' };
    expect(heldElsewhere(Store.APP_STORE, view, 'banca movil')).toBe(true);
    expect(heldElsewhere(Store.APP_STORE, view, 'banca movil segura')).toBe(
      false,
    );
  });

  it('App Store: finds it in another localization the market reads', () => {
    const view = texts({ title: 'Photo Lab' });
    expect(
      heldElsewhere(Store.APP_STORE, view, 'camara', {
        sources: {
          ...sourcesOf(view),
          localized: new Map([
            [
              'us',
              [{ localization: 'es-MX', texts: texts({ title: 'Cámara' }) }],
            ],
          ]),
        },
      }),
    ).toBe(true);
  });

  it.each([
    ['Vert Lab', 'thé vert'],
    ['The Vert Lab', 'thé vert'],
    ['The Tea Lab', 'thé'],
  ])('never reads the free words of %s as %s', (title, keyword) => {
    expect(heldElsewhere(Store.APP_STORE, { title }, keyword)).toBe(false);
    expect(heldElsewhere(Store.GOOGLE_PLAY, { title }, keyword)).toBe(false);
  });

  it('never reads a different word as another spelling', () => {
    expect(
      heldElsewhere(Store.GOOGLE_PLAY, { title: 'Kıbleci' }, 'kible'),
    ).toBe(false);
  });
});

describe('the language of the judged listing', () => {
  const treino = texts({
    title: 'Treino em Casa',
    subtitle: 'Fique em forma sem academia',
    summary: 'Fique em forma sem academia e em pouco tempo',
  });
  const repeats = (
    overrides: Parameters<typeof inputs>[2],
    store: Store = Store.APP_STORE,
  ) =>
    buildListingAudit(
      inputs(store, treino, {
        sources: { ...sourcesOf(treino), listings: new Map([['br', treino]]) },
        ...overrides,
      }),
    )
      .fields.flatMap((field) => field.issues)
      .filter(({ rule }) =>
        ['repeats-title-word', 'keyword-stuffing'].includes(rule),
      )
      .map(({ offendingText }) => offendingText);
  const app = (store: Store) => ({
    store,
    country: 'br',
    defaultLocalization: null,
  });

  it.each([Store.APP_STORE, Store.GOOGLE_PLAY])(
    '%s: a Portuguese listing may repeat a Portuguese filler word',
    (store) => {
      expect(repeats({ app: app(store), market: 'br' }, store)).toEqual([]);
    },
  );

  it('App Store: reads the language of the localization it judges', () => {
    expect(
      repeats({
        app: app(Store.APP_STORE),
        market: 'br',
        localization: 'en-GB',
      }),
    ).toEqual(['em']);
  });
});
