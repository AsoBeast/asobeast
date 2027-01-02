import {
  normalizeText,
  withPlainCommas,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import { pluralize } from "@/lib/format";

const PHRASE_BREAK = /[,\n]/;

export const parseKeywords = (input: string): string[] => [
  ...new Set(
    withPlainCommas(input)
      .split(PHRASE_BREAK)
      .map(normalizeText)
      .filter(Boolean),
  ),
];

export function newKeywords(
  phrases: readonly string[],
  tracked: readonly Pick<TrackedKeywordItem, "text">[],
): string[] {
  const known = new Set(tracked.map(({ text }) => text));
  return phrases.filter((text) => !known.has(text));
}

const ARRIVING =
  "Positions arrive within minutes. The table updates as they land.";

export function addedToast(
  added: number | null,
  sent: number,
): [string, { description: string }] {
  if (added === null) return ["Keywords added", { description: ARRIVING }];
  const known = sent - added;
  return [
    added === 0 ? "No new keywords" : `Tracking ${pluralize(added, "keyword")}`,
    { description: known > 0 ? `${known} already tracked` : ARRIVING },
  ];
}
