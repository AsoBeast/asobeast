import {
  countChars,
  exceedsKeywordWords,
  normalizeText,
  targetSlotRole,
  TRACKED_KEYWORD_CHAR_LIMIT,
  type ListingTargetCandidate,
  type ListingTargetsRequest,
  type ListingTargetsResult,
  type ListingTargetsSaveResult,
  type PlacementSuggestion,
  type TargetNotTracked,
  type TargetScores,
} from "@asobeast/shared";
import { formatCountry, formatList } from "./format";

export type TargetSlots = readonly (string | null)[];

export function slotLabel(index: number): string {
  const role = targetSlotRole(index);
  if (role === "title") return "Title";
  if (role === "subtitle") return `Subtitle ${index}`;
  return `Keyword ${index + 1}`;
}

export const savedSlots = (result: ListingTargetsResult): TargetSlots =>
  result.slots.map((slot) => slot?.text ?? null);

export const withSlot = (
  slots: TargetSlots,
  index: number,
  text: string | null,
): TargetSlots => slots.map((slot, at) => (at === index ? text : slot));

export const withoutSlot = (slots: TargetSlots, index: number): TargetSlots =>
  withSlot(slots, index, null);

export const saveRequestOf = (
  slots: TargetSlots,
  trackMissing = false,
): ListingTargetsRequest => ({
  slots: [...slots],
  ...(trackMissing ? { trackMissing } : {}),
});

export const isEdited = (slots: TargetSlots, saved: TargetSlots): boolean =>
  slots.some((slot, index) => slot !== saved[index]);

export function moveSlot(
  slots: TargetSlots,
  from: number,
  to: number,
): TargetSlots {
  if (to < 0 || to >= slots.length || from === to) return slots;
  return slots.map((slot, index) => {
    if (index === from) return slots[to];
    if (index === to) return slots[from];
    return slot;
  });
}

export const ROLE_SLOT_COUNT = 3;

export function withTopThree(
  slots: TargetSlots,
  candidates: readonly ListingTargetCandidate[],
): TargetSlots {
  const queue = openCandidates(candidates, slots).map(({ text }) => text);
  return slots.map((slot, index) =>
    index < ROLE_SLOT_COUNT && slot === null ? (queue.shift() ?? null) : slot,
  );
}

export const roleSlotsFilled = (slots: TargetSlots): boolean =>
  slots.slice(0, ROLE_SLOT_COUNT).every((slot) => slot !== null);

export function topThreeRefusal(
  slots: TargetSlots,
  candidates: readonly ListingTargetCandidate[],
): string | null {
  if (roleSlotsFilled(slots)) {
    return "Title and subtitle slots are already filled";
  }
  if (openCandidates(candidates, slots).length === 0) {
    return "No tracked keyword is left to pick";
  }
  return null;
}

export const editsAfterSave = (
  edits: TargetSlots | null,
  submitted: readonly (string | null)[],
): TargetSlots | null =>
  edits === null || !isEdited(edits, submitted) ? null : edits;

export const tooManyWords = (typed: string): boolean =>
  exceedsKeywordWords(normalizeText(typed));

export function targetPhrase(typed: string): string | null {
  const text = normalizeText(typed);
  if (
    text === "" ||
    countChars(text) > TRACKED_KEYWORD_CHAR_LIMIT ||
    exceedsKeywordWords(text)
  ) {
    return null;
  }
  return text;
}

export function slotHolding(slots: TargetSlots, text: string): number | null {
  const index = slots.indexOf(text);
  return index === -1 ? null : index;
}

export const openCandidates = (
  candidates: readonly ListingTargetCandidate[],
  slots: TargetSlots,
): ListingTargetCandidate[] =>
  candidates.filter(({ text }) => !slots.includes(text));

export function scoresByPhrase(
  result: ListingTargetsResult,
): ReadonlyMap<string, TargetScores> {
  const scores = new Map<string, TargetScores>();
  for (const { text, lead } of result.candidates) scores.set(text, lead);
  for (const slot of result.slots) {
    if (slot?.lead) scores.set(slot.text, slot.lead);
  }
  return scores;
}

export function placementsByPhrase(
  result: ListingTargetsResult,
): ReadonlyMap<string, PlacementSuggestion> {
  const placements = new Map<string, PlacementSuggestion>();
  for (const { text, placement } of result.candidates) {
    if (placement) placements.set(text, placement);
  }
  for (const slot of result.slots) {
    if (slot?.placement) placements.set(slot.text, slot.placement);
  }
  return placements;
}

export const untrackedByPhrase = (
  result: ListingTargetsResult,
): ReadonlyMap<string, readonly string[]> =>
  new Map(
    result.slots.flatMap((slot) =>
      slot ? [[slot.text, slot.untrackedIn] as const] : [],
    ),
  );

export function readersLine(readers: readonly string[]): string {
  return readers.length === 0
    ? "No market you track reads this localization yet"
    : `Read in ${formatList(readers.map(formatCountry))}`;
}

const slotMarkets = (
  result: ListingTargetsResult,
): (readonly [string, string[]])[] =>
  result.slots.flatMap((slot) =>
    slot
      ? [[slot.text, slot.trackedIn.map(({ country }) => country)] as const]
      : [],
  );

function knownMarkets(result: ListingTargetsResult): Map<string, Set<string>> {
  const known = new Map<string, Set<string>>();
  const pairs = [
    ...result.candidates.map(({ text, markets }) => [text, markets] as const),
    ...slotMarkets(result),
  ];
  for (const [text, countries] of pairs) {
    known.set(text, new Set([...(known.get(text) ?? []), ...countries]));
  }
  return known;
}

export function savedSentence(
  before: ListingTargetsResult | undefined,
  after: ListingTargetsSaveResult,
): string {
  if (after.tracked === 0) return "Targets saved.";
  const earlier = before
    ? knownMarkets(before)
    : new Map<string, Set<string>>();
  const started = slotMarkets(after).flatMap(([text, countries]) => {
    const added = countries.filter(
      (country) => !earlier.get(text)?.has(country),
    );
    return added.length > 0 ? [{ text, added }] : [];
  });
  if (started.length === 0) return "Targets saved.";
  if (started.length > 1) {
    return `Targets saved. ${started.length} keywords are now tracked.`;
  }
  const [{ text, added }] = started;
  return `Targets saved. ${text} is now tracked in ${formatList(added.map(formatCountry))}.`;
}

function countriesByPhrase(
  notTracked: readonly TargetNotTracked[],
): Map<string, string[]> {
  const grouped = new Map<string, string[]>();
  for (const { text, country } of notTracked) {
    grouped.set(text, [...(grouped.get(text) ?? []), country]);
  }
  return grouped;
}

const LIMIT_REASON = "your plan's keyword limit is reached.";

export function notTrackedSentence(
  notTracked: readonly TargetNotTracked[],
): string | null {
  const grouped = countriesByPhrase(notTracked);
  if (grouped.size === 0) return null;
  if (grouped.size > 1) {
    return `${grouped.size} keywords were not tracked: ${LIMIT_REASON}`;
  }
  const [[text, countries]] = grouped;
  return `${text} was not tracked in ${formatList(countries.map(formatCountry))}: ${LIMIT_REASON}`;
}

export const notTrackedLines = (
  notTracked: readonly TargetNotTracked[],
): string[] =>
  [...countriesByPhrase(notTracked)].map(
    ([text, countries]) =>
      `${text} in ${formatList(countries.map(formatCountry))}`,
  );

export const hasSavedTargets = (result: ListingTargetsResult): boolean =>
  result.slots.some((slot) => slot !== null);

export const missingMarkets = (result: ListingTargetsResult): string[] =>
  result.readers.filter((country) =>
    result.slots.some((slot) => slot?.untrackedIn.includes(country)),
  );

export function untrackedLine(countries: readonly string[]): string | null {
  return countries.length === 0
    ? null
    : `Not tracked in ${formatList(countries.map(formatCountry))}`;
}
