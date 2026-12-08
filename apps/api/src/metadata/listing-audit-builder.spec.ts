import { Store } from '@prisma/client';
import { buildListingAudit } from './listing-audit-builder';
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
    });
  });
});
