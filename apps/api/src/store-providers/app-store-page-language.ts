import {
  AppStoreLocalization,
  declaredLanguage,
  isAppStoreLocalization,
} from '@asobeast/shared';
import type { CheerioAPI } from 'cheerio';

interface ListingDocument {
  document: CheerioAPI;
  subtitle?: string;
  subtitleForeign?: boolean;
}

const canonicalSubtag = (subtag: string): string =>
  subtag.length === 4
    ? `${subtag.charAt(0).toUpperCase()}${subtag.slice(1).toLowerCase()}`
    : subtag.toUpperCase();

export function servedLocalization(
  language: string,
): AppStoreLocalization | null {
  const [primary = '', ...subtags] = language.trim().split(/[-_]/);
  const base = declaredLanguage(primary);
  const candidates = [
    ...subtags.map((subtag) => `${base}-${canonicalSubtag(subtag)}`),
    base,
  ];
  return candidates.find(isAppStoreLocalization) ?? null;
}

export function withoutForeignSubtitle<T extends ListingDocument>(
  listing: T,
  localization?: AppStoreLocalization,
): T {
  const language = listing.document('html').attr('lang');
  const served = language === undefined ? null : servedLocalization(language);
  return localization === undefined ||
    served === null ||
    served === localization
    ? listing
    : { ...listing, subtitle: undefined, subtitleForeign: true };
}
