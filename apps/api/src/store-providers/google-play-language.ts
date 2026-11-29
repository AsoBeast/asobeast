import { storefrontLanguage } from '@asobeast/shared';

const REGIONAL_LANGUAGES: ReadonlyMap<string, string> = new Map([
  ['tw', 'zh-TW'],
  ['hk', 'zh-HK'],
]);

export const googlePlayLanguage = (country: string): string =>
  REGIONAL_LANGUAGES.get(country.toLowerCase()) ??
  storefrontLanguage(country) ??
  'en';
