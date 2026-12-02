import type {
  ListingTargetsResult,
  PlacementSuggestion,
  PlacementSuggestionField,
} from "@asobeast/shared";
import { isEdited, ROLE_SLOT_COUNT, type TargetSlots } from "./listing-targets";

type Placements = ReadonlyMap<string, PlacementSuggestion>;

const EXTRA_ORDER: Record<PlacementSuggestionField, number> = {
  title: 0,
  subtitle: 0,
  keywordField: 1,
  shortDescription: 1,
  description: 1,
  skip: 2,
};
const NO_PLACEMENT_ORDER = 3;

export const strengthOrder = (result: ListingTargetsResult): string[] => [
  ...result.slots.flatMap((slot) => (slot ? [slot.text] : [])),
  ...result.candidates.map(({ text }) => text),
];

function strongestFirst(
  phrases: readonly string[],
  strength: readonly string[],
): string[] {
  const rank = (text: string) => {
    const index = strength.indexOf(text);
    return index === -1 ? strength.length : index;
  };
  return phrases.toSorted((left, right) => rank(left) - rank(right));
}

export function applyPlacements(
  slots: TargetSlots,
  placements: Placements,
  strength: readonly string[] = [],
): TargetSlots {
  const phrases = slots.filter((slot) => slot !== null);
  const contenders = strongestFirst(phrases, strength);
  const suggested = (field: PlacementSuggestionField) =>
    contenders.filter((text) => placements.get(text)?.field === field);
  const [title = null] = suggested("title");
  const [first = null, second = null] = suggested("subtitle");
  const roles = [title, first, second];
  const extraOrder = (text: string) => {
    const field = placements.get(text)?.field;
    return field ? EXTRA_ORDER[field] : NO_PLACEMENT_ORDER;
  };
  const rest = phrases
    .filter((text) => !roles.includes(text))
    .sort((left, right) => extraOrder(left) - extraOrder(right));
  const extra = rest.slice(0, slots.length - ROLE_SLOT_COUNT);
  const overflow = rest.slice(extra.length);
  return Array.from({ length: slots.length }, (_, index) =>
    index < ROLE_SLOT_COUNT
      ? (roles[index] ?? overflow.shift() ?? null)
      : (extra[index - ROLE_SLOT_COUNT] ?? null),
  );
}

export function applyRefusal(
  slots: TargetSlots,
  placements: Placements,
  strength: readonly string[] = [],
): string | null {
  if (!slots.some((slot) => slot !== null && placements.has(slot))) {
    return "No target has a suggestion yet";
  }
  if (!isEdited(applyPlacements(slots, placements, strength), slots)) {
    return "Your targets already follow the suggestions";
  }
  return null;
}
