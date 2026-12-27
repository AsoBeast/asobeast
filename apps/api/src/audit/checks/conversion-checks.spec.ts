import {
  appStoreContext,
  FIXTURE_NOW,
  playContext,
} from '../audit-context.fixture';
import { DAY_MS } from '../audit-scoring';
import { conversionChecks } from './conversion-checks';

const checkOf = (checks: ReturnType<typeof conversionChecks>, id: string) =>
  checks.find((item) => item.id === id);

describe('conversionChecks', () => {
  it.each([
    [30, 10],
    [31, 8],
    [60, 8],
    [61, 6],
    [90, 6],
    [91, 3],
    [180, 3],
    [181, 0],
  ])('scores an update %i days ago as %i', (days, score) => {
    const storeUpdatedAt = new Date(FIXTURE_NOW.getTime() - days * DAY_MS);

    expect(
      checkOf(
        conversionChecks(appStoreContext({ storeUpdatedAt })),
        'conversion-update-recency',
      )?.score,
    ).toBe(score);
  });

  it('omits the recency check without an update date', () => {
    expect(
      checkOf(conversionChecks(appStoreContext()), 'conversion-update-recency'),
    ).toBeUndefined();
  });
  it.each([
    [-1, 'The last update was today.'],
    [0, 'The last update was today.'],
    [1, 'The last update was 1 day ago.'],
  ])('words an update %i days ago', (days, sentence) => {
    const storeUpdatedAt = new Date(FIXTURE_NOW.getTime() - days * DAY_MS);
    const recency = checkOf(
      conversionChecks(appStoreContext({ storeUpdatedAt })),
      'conversion-update-recency',
    );

    expect(recency?.detail).toBe(sentence);
  });

  it('counts days by the UTC date and scores the time that passed', () => {
    const context = appStoreContext({
      now: new Date('2026-12-24T01:00:00Z'),
      storeUpdatedAt: new Date('2026-12-23T23:00:00Z'),
    });

    expect(
      checkOf(conversionChecks(context), 'conversion-update-recency'),
    ).toMatchObject({
      score: 10,
      detail: 'The last update was 1 day ago.',
    });
  });

  it('groups the digits of a long gap since the last update', () => {
    const storeUpdatedAt = new Date(FIXTURE_NOW.getTime() - 1234 * DAY_MS);

    expect(
      checkOf(
        conversionChecks(appStoreContext({ storeUpdatedAt })),
        'conversion-update-recency',
      ),
    ).toMatchObject({
      detail: 'The last update was 1,234 days ago.',
      advice: {
        fix: 'The last update was 1,234 days ago. Stores and shoppers read recency as maintenance.',
      },
    });
  });

  it('groups the digits of the release notes length', () => {
    const releaseNotes = 'x'.repeat(1234);

    expect(
      checkOf(
        conversionChecks(appStoreContext({ facts: { releaseNotes } })),
        'conversion-release-notes',
      )?.detail,
    ).toBe('Release notes are 1,234 characters long.');
  });

  it('calls notes empty words only when it can read that they are', () => {
    const adviceFor = (releaseNotes: string) =>
      checkOf(
        conversionChecks(appStoreContext({ facts: { releaseNotes } })),
        'conversion-release-notes',
      )?.advice;

    expect(adviceFor('Bug fixes.')?.fix).toBe(
      '“Bug fixes.” tells a shopper nothing.',
    );
    for (const notes of [
      '2027年の運勢にリニューアルしました！',
      'Added dark mode and widgets.',
    ]) {
      expect(adviceFor(notes)).toEqual({
        title: 'Say more about what changed in your release notes',
        fix: `Your notes are short: “${notes}”. Name what changed and what it does for the user.`,
      });
    }
  });

  it.each([
    [null, 0],
    ['Bug fixes and improvements.', 5],
    ['x'.repeat(39), 5],
    ['Adds a world map mode with 40 new cities.', 10],
  ])('scores release notes %s as %i', (releaseNotes, score) => {
    expect(
      checkOf(
        conversionChecks(appStoreContext({ facts: { releaseNotes } })),
        'conversion-release-notes',
      )?.score,
    ).toBe(score);
  });

  it.each([
    [[], null],
    [['EN'], 4],
    [['EN', 'PL'], 6],
    [['EN', 'PL', 'DE', 'FR'], 6],
    [['EN', 'PL', 'DE', 'FR', 'ES'], 8],
    [['EN', 'PL', 'DE', 'FR', 'ES', 'IT', 'PT', 'JA', 'KO', 'ZH'], 10],
  ])('scores languages %j as %s', (languages, score) => {
    expect(
      checkOf(
        conversionChecks(appStoreContext({ facts: { languages } })),
        'conversion-localizations',
      )?.score ?? null,
    ).toBe(score);
  });

  it('checks a privacy policy on Google Play only', () => {
    expect(conversionChecks(playContext()).map((item) => item.id)).toContain(
      'conversion-privacy-policy',
    );
    expect(
      conversionChecks(appStoreContext()).map((item) => item.id),
    ).not.toContain('conversion-privacy-policy');
  });

  it('omits the localizations check on Google Play, which lists no languages', () => {
    expect(
      conversionChecks(playContext()).map((item) => item.id),
    ).not.toContain('conversion-localizations');
  });
});
