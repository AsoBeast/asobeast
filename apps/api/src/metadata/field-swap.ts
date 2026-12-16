import {
  contentWordsOf,
  countChars,
  listedFormOf,
  MetadataField,
  titleNameOf,
  TrackedKeywordItem,
} from '@asobeast/shared';

const SEPARATOR_CHARS = 1;

export interface FieldSwap {
  keeps: string[];
  freed: number;
}

export type FieldSwaps = (
  field: MetadataField,
  value: string,
  incoming: TrackedKeywordItem,
) => FieldSwap;

interface FieldWords {
  words: string[];
  worth: ReadonlyMap<string, number>;
}

const worthOf = ({ opportunity }: TrackedKeywordItem): number =>
  opportunity ?? 0;

const heldWorthOf = (keyword: TrackedKeywordItem): number =>
  keyword.latestPosition === null ? worthOf(keyword) : Number.POSITIVE_INFINITY;

function fieldWordsOf(
  field: MetadataField,
  value: string,
  tracked: readonly TrackedKeywordItem[],
): FieldWords {
  const words = contentWordsOf(value);
  const present = new Set(words);
  const worth = new Map<string, number>();
  const raise = (text: string, amount: number): void => {
    for (const word of contentWordsOf(text)) {
      const held = present.has(word) ? word : listedFormOf(word, present);
      if (held) worth.set(held, Math.max(worth.get(held) ?? 0, amount));
    }
  };
  if (field === 'title') {
    raise(titleNameOf(value).text, Number.POSITIVE_INFINITY);
  }
  tracked.forEach((keyword) => raise(keyword.text, heldWorthOf(keyword)));
  return { words, worth };
}

export function fieldSwaps(tracked: readonly TrackedKeywordItem[]): FieldSwaps {
  const byField = new Map<string, FieldWords>();
  return (field, value, incoming) => {
    const key = `${field}~${value}`;
    const { words, worth } =
      byField.get(key) ?? fieldWordsOf(field, value, tracked);
    byField.set(key, { words, worth });
    const isKept = (word: string): boolean =>
      (worth.get(word) ?? Number.NEGATIVE_INFINITY) >= worthOf(incoming);
    return {
      keeps: words.filter(isKept),
      freed: words
        .filter((word) => !isKept(word))
        .reduce((sum, word) => sum + countChars(word) + SEPARATOR_CHARS, 0),
    };
  };
}
