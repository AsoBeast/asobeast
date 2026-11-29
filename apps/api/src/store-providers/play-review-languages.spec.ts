import { GOOGLE_PLAY_STOREFRONTS } from '@asobeast/shared';
import { googlePlayLanguage } from './google-play-language';
import {
  googlePlayReviewLanguages,
  PLAY_REVIEW_LANGUAGES_MAX,
} from './play-review-languages';

describe('googlePlayReviewLanguages', () => {
  it.each([
    ['be', ['en', 'nl', 'fr']],
    ['ca', ['en', 'fr']],
    ['ch', ['de', 'fr', 'it', 'en']],
    ['lu', ['en', 'fr', 'de']],
    ['tw', ['zh-TW']],
    ['hk', ['zh-HK']],
    ['us', ['en']],
    ['gb', ['en']],
    ['de', ['de']],
    ['es', ['es', 'ca', 'en']],
    ['pe', ['en', 'es']],
    ['in', ['en']],
    ['zz', ['en']],
  ])('reads %s reviews in %j', (country, languages) => {
    expect(googlePlayReviewLanguages(country)).toEqual(languages);
  });

  it('starts every storefront with the language its listing is read in', () => {
    for (const country of [...GOOGLE_PLAY_STOREFRONTS, 'zz']) {
      expect(googlePlayReviewLanguages(country)[0]).toBe(
        googlePlayLanguage(country),
      );
    }
  });

  it('never reads more than the cap', () => {
    for (const country of GOOGLE_PLAY_STOREFRONTS) {
      expect(googlePlayReviewLanguages(country).length).toBeLessThanOrEqual(
        PLAY_REVIEW_LANGUAGES_MAX,
      );
    }
  });
});
