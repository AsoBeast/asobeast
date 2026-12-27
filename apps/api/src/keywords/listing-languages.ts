import { Store } from '@prisma/client';
import {
  type AppStoreLocalization,
  defaultLocalizationIn,
  type DefaultingListing,
  localizationLanguage,
  marketLanguages,
  storefrontLanguage,
} from '@asobeast/shared';

export function listingLanguages(
  store: Store,
  country: string,
): readonly string[] {
  if (store === Store.APP_STORE) {
    return marketLanguages(country);
  }
  const language = storefrontLanguage(country);
  return language === null || language === 'en' ? [] : [language];
}

export function defaultListingLanguages(
  app: DefaultingListing & { store: Store },
  market: string = app.country,
): readonly string[] {
  if (app.store !== Store.APP_STORE) {
    return listingLanguages(app.store, market);
  }
  const tag = defaultLocalizationIn(app, market);
  const own = localizationLanguage(tag);
  const isKnown = market === app.country && tag === app.defaultLocalization;
  return isKnown
    ? [own]
    : [...new Set([...listingLanguages(app.store, market), own])];
}

export const judgedListingLanguages = (
  app: DefaultingListing & { store: Store },
  market: string,
  localization: AppStoreLocalization | null,
): readonly string[] =>
  localization === null
    ? defaultListingLanguages(app, market)
    : [localizationLanguage(localization)];
