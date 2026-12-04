import { Store } from '@prisma/client';
import {
  AppStoreLocalization,
  declaredLanguage,
  localizationLanguage,
} from '@asobeast/shared';
import { ComparableListing, servesLocalization } from './localization-served';

export interface PageRead {
  localization: AppStoreLocalization;
  listing: ComparableListing;
  stored: boolean;
}

export interface FirstPages {
  store: ReadonlySet<AppStoreLocalization>;
  withheld: AppStoreLocalization[];
}

const serves = (fallback: ComparableListing, listing: ComparableListing) =>
  servesLocalization(Store.APP_STORE, fallback, listing);

const repeats = (page: PageRead, other: PageRead): boolean =>
  !serves(other.listing, page.listing) || !serves(page.listing, other.listing);

export function firstPagesToStore(
  reads: readonly PageRead[],
  fallback: ComparableListing,
  declared: readonly string[],
  anyFailed: boolean,
): FirstPages {
  const languages = new Set(declared.map(declaredLanguage));
  const isDeclared = (page: PageRead): boolean =>
    languages.has(declaredLanguage(localizationLanguage(page.localization)));
  const pages = reads.filter(
    (page) => page.stored || serves(fallback, page.listing),
  );
  const beats = (page: PageRead, other: PageRead): boolean => {
    if (isDeclared(page) !== isDeclared(other)) return isDeclared(page);
    return !other.stored && pages.indexOf(page) < pages.indexOf(other);
  };
  const kept = pages.filter(
    (page) =>
      !page.stored &&
      pages.every(
        (other) =>
          other === page || !repeats(page, other) || beats(page, other),
      ),
  );
  const withheld = anyFailed ? kept.filter((page) => !isDeclared(page)) : [];
  return {
    store: new Set(
      kept
        .filter((page) => !withheld.includes(page))
        .map((page) => page.localization),
    ),
    withheld: withheld.map((page) => page.localization),
  };
}
