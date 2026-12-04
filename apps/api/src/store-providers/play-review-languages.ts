import { marketLanguages } from '@asobeast/shared';
import { googlePlayLanguage } from './google-play-language';

export const PLAY_REVIEW_LANGUAGES_MAX = 4;

const ENGLISH = 'en';

const baseOf = (tag: string): string => tag.split('-')[0];

const withLanguage = (languages: string[], language: string): string[] =>
  languages.some((known) => baseOf(known) === baseOf(language))
    ? languages
    : [...languages, language];

export function googlePlayReviewLanguages(country: string): string[] {
  const read = marketLanguages(country).reduce(withLanguage, [
    googlePlayLanguage(country),
  ]);
  const languages = read.length > 1 ? withLanguage(read, ENGLISH) : read;
  return languages.length > PLAY_REVIEW_LANGUAGES_MAX
    ? languages.slice(0, 1)
    : languages;
}
