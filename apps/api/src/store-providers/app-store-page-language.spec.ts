import { APP_STORE_LOCALIZATION_IDS } from '@asobeast/shared';
import * as cheerio from 'cheerio';
import { pageLanguage } from './app-store-languages';
import {
  servedLocalization,
  withoutForeignSubtitle,
} from './app-store-page-language';

const pageIn = (lang: string | null) => ({
  document: cheerio.load(
    `<html${lang === null ? '' : ` lang="${lang}"`}><body><h1>App</h1></body></html>`,
  ),
  subtitle: 'Daily Journal & Memories',
});

describe('the localization a product page answered in', () => {
  it.each([
    ['en-AU', 'en-AU'],
    ['en-GB', 'en-GB'],
    ['zh-Hans-CN', 'zh-Hans'],
    ['zh-Hant-TW', 'zh-Hant'],
    ['zh-Hant-HK', 'zh-Hant'],
    ['fr-FR', 'fr'],
    ['fr-CA', 'fr-CA'],
    ['nl', 'nl'],
    ['nb-NO', 'no'],
    ['de-CH', 'de'],
    ['EN-gb', 'en-GB'],
  ])('reads a page answering in %s as %s', (language, localization) => {
    expect(servedLocalization(language)).toBe(localization);
  });

  it.each(['en-IN', 'es-419', 'zh', ''])(
    'reads no localization from a page answering in %p',
    (language) => {
      expect(servedLocalization(language)).toBeNull();
    },
  );

  it.each(APP_STORE_LOCALIZATION_IDS)(
    'recognizes a page that answers in the %s it was asked for',
    (tag) => {
      expect(servedLocalization(pageLanguage(tag))).toBe(tag);
    },
  );

  it('drops the subtitle of a page that answered in another localization', () => {
    expect(withoutForeignSubtitle(pageIn('en-AU'), 'en-GB')).toMatchObject({
      subtitle: undefined,
      subtitleForeign: true,
    });
  });

  it('keeps the subtitle of a page that answered in the localization asked for', () => {
    expect(withoutForeignSubtitle(pageIn('en-GB'), 'en-GB').subtitle).toBe(
      'Daily Journal & Memories',
    );
  });

  it.each([null, 'en-IN'])(
    'keeps the subtitle of a page whose language %p cannot be told apart',
    (lang) => {
      expect(withoutForeignSubtitle(pageIn(lang), 'en-GB').subtitle).toBe(
        'Daily Journal & Memories',
      );
    },
  );

  it('keeps the subtitle of the default listing whatever its language', () => {
    expect(withoutForeignSubtitle(pageIn('en-AU')).subtitle).toBe(
      'Daily Journal & Memories',
    );
  });
});
