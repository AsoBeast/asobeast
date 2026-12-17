import {
  contentWordsOf,
  countChars,
  MetadataField,
  tokenize,
  TrackedKeywordItem,
} from '@asobeast/shared';
import { heldWordsIn } from './held-words';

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

export interface SwapFacts {
  names: readonly string[];
  keywordsIn: (
    field: MetadataField,
    value: string,
  ) => readonly TrackedKeywordItem[];
  unwantedIn: (field: MetadataField) => ReadonlySet<string>;
}

type WordWorth = ReadonlyMap<string, number>;

const worthOf = ({ opportunity }: TrackedKeywordItem): number =>
  opportunity ?? 0;

const heldWorthOf = (keyword: TrackedKeywordItem): number =>
  keyword.latestPosition === null && keyword.keywordClass !== 'ownBrand'
    ? worthOf(keyword)
    : Number.POSITIVE_INFINITY;

function wordWorthOf(
  { names, keywordsIn, unwantedIn }: SwapFacts,
  field: MetadataField,
  value: string,
): WordWorth {
  const heldIn = heldWordsIn(value);
  const worth = new Map<string, number>();
  const raise = (words: ReadonlySet<string>, amount: number): void =>
    words.forEach((word) =>
      worth.set(word, Math.max(worth.get(word) ?? 0, amount)),
    );
  for (const name of names) {
    const { words, whole } = heldIn(name);
    if (whole) raise(words, Number.POSITIVE_INFINITY);
  }
  for (const keyword of keywordsIn(field, value)) {
    raise(heldIn(keyword.text).words, heldWorthOf(keyword));
  }
  unwantedIn(field).forEach((word) => worth.delete(word));
  return worth;
}

export function fieldSwaps(facts: SwapFacts): FieldSwaps {
  const byField = new Map<string, WordWorth>();
  return (field, value, incoming) => {
    const key = `${field}~${value}`;
    const worth = byField.get(key) ?? wordWorthOf(facts, field, value);
    byField.set(key, worth);
    const isKept = (word: string): boolean =>
      (worth.get(word) ?? Number.NEGATIVE_INFINITY) >= worthOf(incoming);
    const words = tokenize(value);
    const content = new Set(contentWordsOf(value));
    return {
      keeps: [...new Set(words)].filter(isKept),
      freed: words
        .filter((word) => content.has(word) && !isKept(word))
        .reduce((sum, word) => sum + countChars(word) + SEPARATOR_CHARS, 0),
    };
  };
}
