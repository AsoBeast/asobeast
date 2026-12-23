import { normalizeText, type TrackedKeywordItem } from "@asobeast/shared";

const PHRASE_BREAK = /[,\n、，،]/;

export const parseKeywords = (input: string): string[] => [
  ...new Set(input.split(PHRASE_BREAK).map(normalizeText).filter(Boolean)),
];

export function newKeywords(
  phrases: readonly string[],
  tracked: readonly Pick<TrackedKeywordItem, "text" | "country">[],
  market: string,
): string[] {
  const known = new Set(
    tracked.filter(({ country }) => country === market).map(({ text }) => text),
  );
  return phrases.filter((text) => !known.has(text));
}
