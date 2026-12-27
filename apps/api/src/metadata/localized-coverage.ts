import {
  contentWordsOf,
  isFormOfPresent,
  tokenize,
  type CoverageFieldStatus,
  type MetadataField,
} from '@asobeast/shared';
import { wordMatch } from '../keywords/keyword-breakdown-fields';
import { coversKeyword } from '../keywords/keyword-coverage';

export interface Surface {
  field: MetadataField;
  value: string;
  unread?: boolean;
}

export interface LocalizedSurfaces {
  localization: string;
  surfaces: readonly Surface[];
}

const unreadIn = (
  field: MetadataField,
  localized: readonly LocalizedSurfaces[],
): boolean =>
  localized.some((listing) =>
    listing.surfaces.some(
      (surface) => surface.field === field && surface.unread === true,
    ),
  );

export function judgeFields(
  text: string,
  surfaces: readonly Surface[],
  localized: readonly LocalizedSurfaces[],
): CoverageFieldStatus[] {
  return surfaces.map(({ field, value, unread }) => {
    if (coversKeyword(value, text)) return { field, covered: true };
    const found = localized.find((listing) =>
      listing.surfaces.some(
        (surface) =>
          surface.field === field && coversKeyword(surface.value, text),
      ),
    );
    if (found) {
      return { field, covered: true, localization: found.localization };
    }
    return unread === true || unreadIn(field, localized)
      ? { field, covered: false, unread: true }
      : { field, covered: false };
  });
}

const holdsEveryWord = (
  surfaces: readonly Surface[],
  words: readonly string[],
): boolean =>
  words.every((word) =>
    surfaces.some(({ value }) => wordMatch(value, word) === 'exact'),
  );

export const holdsWordsOf = (
  surfaces: readonly Surface[],
  words: readonly string[],
): boolean => {
  const present = new Set(surfaces.flatMap(({ value }) => tokenize(value)));
  return holdsEveryWord(
    surfaces,
    words.filter((word) => !isFormOfPresent(word, present)),
  );
};

export function wordsSplit(
  text: string,
  surfaces: readonly Surface[],
  localized: readonly LocalizedSurfaces[],
  fields?: ReadonlySet<MetadataField>,
): boolean {
  const words = contentWordsOf(text);
  const within = (group: readonly Surface[]): readonly Surface[] =>
    fields ? group.filter(({ field }) => fields.has(field)) : group;
  return (
    words.length > 0 &&
    [surfaces, ...localized.map((listing) => listing.surfaces)].some((group) =>
      holdsWordsOf(within(group), words),
    )
  );
}
