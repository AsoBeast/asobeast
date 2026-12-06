import {
  APP_STORE_LOCALIZATION_IDS,
  APP_STORE_STOREFRONTS,
  nativeLocalizations,
} from '@asobeast/shared';
import { lookupLanguage, pageLanguage } from './app-store-languages';

const LOOKUP = /^[a-z]{2}(?:[_-][A-Za-z]{2})?$/;
const PAGE = /^[a-z]{2}(?:-[A-Z][a-z]{3})?(?:-[A-Z]{2})?$/;

const NATIVE = [
  ...new Set(
    APP_STORE_STOREFRONTS.flatMap((country) => nativeLocalizations(country)),
  ),
];

describe('app store language parameters', () => {
  it('asks the lookup for norwegian and simplified chinese the way it accepts them', () => {
    expect(lookupLanguage('no')).toBe('nb');
    expect(lookupLanguage('zh-Hans')).toBe('zh_cn');
    expect(pageLanguage('no')).toBe('nb');
    expect(pageLanguage('zh-Hans')).toBe('zh-Hans');
  });

  it('passes every other tag through', () => {
    expect(lookupLanguage('pl')).toBe('pl');
    expect(lookupLanguage('es-MX')).toBe('es-MX');
    expect(pageLanguage('fr-CA')).toBe('fr-CA');
  });

  it('asks the lookup for traditional chinese the way it accepts it', () => {
    expect(lookupLanguage('zh-Hant')).toBe('zh_tw');
  });

  it('asks the page for traditional chinese the way the page offers it', () => {
    expect(pageLanguage('zh-Hant')).toBe('zh-Hant-TW');
  });

  it.each(APP_STORE_LOCALIZATION_IDS)(
    'has a well formed lookup value for %s, which detection may probe',
    (tag) => {
      expect(lookupLanguage(tag)).toMatch(LOOKUP);
      expect(lookupLanguage(tag)).not.toBe('no');
      expect(lookupLanguage(tag)).not.toMatch(/hans|hant/i);
    },
  );

  it.each(NATIVE)('has a well formed lookup and page value for %s', (tag) => {
    expect(lookupLanguage(tag)).toMatch(LOOKUP);
    expect(lookupLanguage(tag)).not.toBe('no');
    expect(lookupLanguage(tag)).not.toMatch(/hans|hant/i);
    expect(pageLanguage(tag)).toMatch(PAGE);
  });
});
