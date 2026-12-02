import { Store } from '@prisma/client';
import {
  knownReviewLanguages,
  reviewLanguagesOf,
  unsyncedReviewLanguages,
} from './review-languages';

describe('reviewLanguagesOf', () => {
  it('reads a Google Play storefront in each of its review languages', () => {
    expect(reviewLanguagesOf(Store.GOOGLE_PLAY, 'be')).toEqual([
      'en',
      'nl',
      'fr',
    ]);
    expect(reviewLanguagesOf(Store.GOOGLE_PLAY, 'us')).toEqual(['en']);
  });

  it('reads the App Store feed in no language of its own', () => {
    expect(reviewLanguagesOf(Store.APP_STORE, 'be')).toEqual([]);
  });
});

describe('unsyncedReviewLanguages', () => {
  it.each([
    [['en', 'nl', 'fr'], [], ['nl', 'fr']],
    [['en', 'nl', 'fr'], ['en', 'nl', 'fr'], []],
    [['en', 'nl', 'fr'], ['en', 'nl'], ['fr']],
    [['de', 'fr', 'it', 'en'], ['de', 'fr', 'it'], ['en']],
    [['en'], [], []],
    [['en'], ['en'], []],
    [[], [], []],
  ])('of %j after %j is %j', (wanted, synced, unsynced) => {
    expect(unsyncedReviewLanguages(wanted, synced)).toEqual(unsynced);
  });
});

describe('knownReviewLanguages', () => {
  it.each([
    [['en', 'nl', 'fr'], [], ['en']],
    [
      ['en', 'nl', 'fr'],
      ['en', 'nl', 'fr'],
      ['en', 'nl', 'fr'],
    ],
    [
      ['en', 'nl', 'fr'],
      ['nl', 'en'],
      ['en', 'nl'],
    ],
    [['en', 'nl'], ['en', 'de'], ['en']],
    [[], [], []],
  ])('of %j after %j is %j in storefront order', (wanted, synced, known) => {
    expect(knownReviewLanguages(wanted, synced)).toEqual(known);
  });
});
