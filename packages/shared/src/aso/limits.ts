import { Store } from '../index';

export const METADATA_FIELDS = [
  'title',
  'subtitle',
  'keywordField',
  'description',
  'promotionalText',
  'whatsNew',
  'shortDescription',
] as const;
export type MetadataField = (typeof METADATA_FIELDS)[number];

export interface FieldLimit {
  limit: number;
  indexed: boolean;
}

export const STORE_FIELD_LIMITS: Record<
  Store,
  Partial<Record<MetadataField, FieldLimit>>
> = {
  APP_STORE: {
    title: { limit: 30, indexed: true },
    subtitle: { limit: 30, indexed: true },
    keywordField: { limit: 100, indexed: true },
    description: { limit: 4000, indexed: false },
    promotionalText: { limit: 170, indexed: false },
    whatsNew: { limit: 4000, indexed: false },
  },
  GOOGLE_PLAY: {
    title: { limit: 30, indexed: true },
    shortDescription: { limit: 80, indexed: true },
    description: { limit: 4000, indexed: true },
  },
};

export const KEYWORD_FIELD_CHAR_LIMIT =
  STORE_FIELD_LIMITS.APP_STORE.keywordField!.limit;

export const TRACKED_KEYWORD_CHAR_LIMIT = 100;

export const MAX_KEYWORD_WORDS = 5;

export const exceedsKeywordWords = (normalized: string): boolean =>
  normalized !== '' && normalized.split(' ').length > MAX_KEYWORD_WORDS;

export const KEYWORD_FIELD_INPUT_LIMIT = 10 * KEYWORD_FIELD_CHAR_LIMIT;

export const KEYWORD_BULK_ADD_LIMIT = 200;

export const KEYWORD_IMPORT_LIMIT = 500;

export const KEYWORD_BULK_CHANGE_LIMIT = 500;

export function countChars(text: string): number {
  return [...text].length;
}

export function truncateChars(text: string, limit: number): string {
  return [...text].slice(0, Math.max(0, limit)).join('');
}

export function freeChars(limit: number, chars: number): number {
  return Math.max(0, limit - chars);
}

export const KEYWORD_MIN_CHARS = 3;
