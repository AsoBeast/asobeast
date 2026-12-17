import {
  CURRENCY_PATTERN,
  RatingCounts,
  RATING_STARS,
  releaseNotesLines,
  releaseNotesText,
} from '@asobeast/shared';
import { Store } from '@prisma/client';
import { asRecord } from './record';

export interface RawAppFacts {
  screenshotCount: number | null;
  ipadScreenshotCount: number | null;
  genres: string[];
  releaseNotes: string | null;
  languages: string[];
  contentRating: string | null;
  genreKey: string | null;
  genreName: string | null;
  videoUrl: string | null;
  featureGraphicUrl: string | null;
  previewVideoCount: number | null;
  supportsIpad: boolean;
  developerName: string | null;
  currentVersionScore: number | null;
  currentVersionReviews: number | null;
  privacyPolicyUrl: string | null;
  iconUrl: string | null;
  screenshotUrls: string[];
}

const EMPTY_FACTS: RawAppFacts = {
  screenshotCount: null,
  ipadScreenshotCount: null,
  genres: [],
  releaseNotes: null,
  languages: [],
  contentRating: null,
  genreKey: null,
  genreName: null,
  videoUrl: null,
  featureGraphicUrl: null,
  previewVideoCount: null,
  supportsIpad: false,
  developerName: null,
  currentVersionScore: null,
  currentVersionReviews: null,
  privacyPolicyUrl: null,
  iconUrl: null,
  screenshotUrls: [],
};

const arrayLength = (value: unknown): number | null =>
  Array.isArray(value) ? value.length : null;

const stringArray = (value: unknown): string[] =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string')
    : [];

const nonEmptyString = (value: unknown): string | null =>
  typeof value === 'string' && value.trim().length > 0 ? value : null;

const trimmedString = (value: unknown): string | null => {
  if (typeof value !== 'string') {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const numeric = (value: unknown): number | null => {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  const text = trimmedString(value);
  if (text === null) {
    return null;
  }
  const parsed = Number(text);
  return Number.isFinite(parsed) ? parsed : null;
};

const DIGITS_ONLY = /^\d+$/;

const digitsToNumber = (text: string): number | null => {
  const trimmed = text.trim();
  return DIGITS_ONLY.test(trimmed) ? Number(trimmed) : null;
};

const positiveInteger = (value: unknown): number | null => {
  const candidate = typeof value === 'string' ? digitsToNumber(value) : value;
  return typeof candidate === 'number' &&
    Number.isSafeInteger(candidate) &&
    candidate > 0
    ? candidate
    : null;
};

const countOf = (value: unknown): number | null => {
  const parsed = numeric(value);
  return parsed !== null && parsed >= 0 && Number.isInteger(parsed)
    ? parsed
    : null;
};

const categoryNames = (value: unknown): string[] =>
  Array.isArray(value)
    ? value
        .map((entry) => asRecord(entry)?.name)
        .filter((name): name is string => typeof name === 'string')
    : [];

const supportsIpad = (raw: unknown): boolean =>
  stringArray(asRecord(raw)?.supportedDevices).some((device) =>
    device.startsWith('iPad'),
  );

export function previewVideoCount(raw: unknown): number | null {
  const extract = asRecord(asRecord(raw)?.pageExtract);
  return extract === null ? null : arrayLength(extract.previewVideoUrls);
}

export function screenshotsCount(raw: unknown): number | null {
  return arrayLength(asRecord(raw)?.screenshots);
}

export function primaryGenreId(raw: unknown): number | null {
  return positiveInteger(asRecord(raw)?.primaryGenreId);
}

export function primaryGenreKey(store: Store, raw: unknown): string | null {
  if (store === Store.GOOGLE_PLAY) {
    return nonEmptyString(asRecord(raw)?.genreId);
  }
  const id = primaryGenreId(raw);
  return id === null ? null : String(id);
}

export function primaryGenreName(store: Store, raw: unknown): string | null {
  if (store === Store.GOOGLE_PLAY) {
    return nonEmptyString(asRecord(raw)?.genre);
  }
  return nonEmptyString(asRecord(raw)?.primaryGenre);
}

export function developerId(store: Store, raw: unknown): string | null {
  const record = asRecord(raw);
  if (!record) {
    return null;
  }
  if (store === Store.GOOGLE_PLAY) {
    return nonEmptyString(record.developerId);
  }
  const id = numeric(record.artistId ?? record.developerId);
  return id === null ? null : String(id);
}

export function contentRatingOf(raw: unknown): string | null {
  return nonEmptyString(asRecord(raw)?.contentRating);
}

export function storeDeveloperNameOf(raw: unknown): string | null {
  return trimmedString(asRecord(raw)?.developer);
}

export function storePackageIdOf(raw: unknown): string | null {
  return nonEmptyString(asRecord(raw)?.appId);
}

export function ratingCountsOf(value: unknown): RatingCounts | null {
  const histogram = asRecord(value);
  if (!histogram) {
    return null;
  }
  const counts = {} as RatingCounts;
  for (const star of RATING_STARS) {
    const bucket = countOf(histogram[star]);
    if (bucket === null) {
      return null;
    }
    counts[star] = bucket;
  }
  return counts;
}

export function ratingHistogram(
  store: Store,
  raw: unknown,
): RatingCounts | null {
  return store === Store.GOOGLE_PLAY
    ? ratingCountsOf(asRecord(raw)?.histogram)
    : null;
}

export function isPaid(raw: unknown): boolean {
  const value = asRecord(raw)?.price;
  return typeof value === 'number' && value > 0;
}

export function currencyOf(raw: unknown): string | null {
  const code = trimmedString(asRecord(raw)?.currency)?.toUpperCase();
  return code !== undefined && CURRENCY_PATTERN.test(code) ? code : null;
}

const playReleaseNotes = (
  record: Record<string, unknown> | null,
): string | null => {
  const notes = record?.recentChanges;
  if (typeof notes !== 'string') {
    return null;
  }
  const plainText = typeof record?.recentChangesHTML === 'string';
  return trimmedString(
    plainText ? releaseNotesLines(notes) : releaseNotesText(notes),
  );
};

export function releaseNotesFor(store: Store, raw: unknown): string | null {
  const record = asRecord(raw);
  return store === Store.GOOGLE_PLAY
    ? playReleaseNotes(record)
    : trimmedString(record?.releaseNotes);
}

export function extractAppStoreRawFacts(raw: unknown): RawAppFacts {
  const record = asRecord(raw);
  if (!record) {
    return { ...EMPTY_FACTS };
  }
  return {
    screenshotCount: arrayLength(record.screenshots),
    ipadScreenshotCount: arrayLength(record.ipadScreenshots),
    genres: stringArray(record.genres),
    releaseNotes: nonEmptyString(record.releaseNotes),
    languages: stringArray(record.languages),
    contentRating: contentRatingOf(record),
    genreKey: primaryGenreKey(Store.APP_STORE, record),
    genreName: nonEmptyString(record.primaryGenre),
    videoUrl: null,
    featureGraphicUrl: null,
    previewVideoCount: previewVideoCount(record),
    supportsIpad: supportsIpad(record),
    developerName: storeDeveloperNameOf(record),
    currentVersionScore: numeric(record.currentVersionScore),
    currentVersionReviews: countOf(record.currentVersionReviewCount),
    privacyPolicyUrl: null,
    iconUrl: nonEmptyString(record.icon),
    screenshotUrls: stringArray(record.screenshots),
  };
}

export function extractGooglePlayRawFacts(raw: unknown): RawAppFacts {
  const record = asRecord(raw);
  if (!record) {
    return { ...EMPTY_FACTS };
  }
  return {
    screenshotCount: arrayLength(record.screenshots),
    ipadScreenshotCount: null,
    genres: categoryNames(record.categories),
    releaseNotes: playReleaseNotes(record),
    languages: [],
    contentRating: contentRatingOf(record),
    genreKey: nonEmptyString(record.genreId),
    genreName: nonEmptyString(record.genre),
    videoUrl: nonEmptyString(record.video),
    featureGraphicUrl: nonEmptyString(record.headerImage),
    previewVideoCount: null,
    supportsIpad: false,
    developerName: storeDeveloperNameOf(record),
    currentVersionScore: null,
    currentVersionReviews: null,
    privacyPolicyUrl: nonEmptyString(record.privacyPolicy),
    iconUrl: nonEmptyString(record.icon),
    screenshotUrls: stringArray(record.screenshots),
  };
}

export function extractRawFacts(store: Store, raw: unknown): RawAppFacts {
  return store === Store.GOOGLE_PLAY
    ? extractGooglePlayRawFacts(raw)
    : extractAppStoreRawFacts(raw);
}
