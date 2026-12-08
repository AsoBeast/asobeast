import type {
  ActionPlacement,
  MetadataField,
  PlacementBlock,
} from '@asobeast/shared';
import type { KeywordPlacement } from '../../metadata/keyword-placements';

export type PlacementAdvice =
  { placements: ActionPlacement[] } | { blockedBy: PlacementBlock[] };

export const isClean = (placement: KeywordPlacement): boolean =>
  placement.blockedBy.length === 0;

export const inFields =
  (fields: readonly MetadataField[]) =>
  (placement: KeywordPlacement): boolean =>
    fields.includes(placement.field);

export const isBlocked = (
  advice: PlacementAdvice,
): advice is { blockedBy: PlacementBlock[] } => 'blockedBy' in advice;

const toActionPlacement = ({
  field,
  words,
  needs,
  free,
  room,
}: KeywordPlacement): ActionPlacement => ({ field, words, needs, free, room });

export function adviceFrom(
  considered: readonly KeywordPlacement[],
  chosen: readonly KeywordPlacement[],
): PlacementAdvice {
  if (chosen.length === 0) {
    return {
      blockedBy: [
        ...new Set(considered.flatMap((placement) => placement.blockedBy)),
      ].sort(),
    };
  }
  return {
    placements: [
      ...chosen.filter((placement) => placement.room),
      ...chosen.filter((placement) => !placement.room),
    ].map(toActionPlacement),
  };
}
