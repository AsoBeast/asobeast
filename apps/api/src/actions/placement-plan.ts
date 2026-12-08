import type {
  ActionPlacement,
  MetadataField,
  MetadataFieldAudit,
} from '@asobeast/shared';

export interface PlannedKeyword {
  keywordId: string;
  impact: number;
  placements: readonly ActionPlacement[];
}

export type FieldBudget = ReadonlyMap<MetadataField, number>;

export interface PlacementPlan {
  planned: Map<string, ActionPlacement[]>;
  left: FieldBudget;
}

export function budgetOf(fields: readonly MetadataFieldAudit[]): FieldBudget {
  return new Map(
    fields.map((field) => [field.field, field.limit - field.chars]),
  );
}

const byImpact = (left: PlannedKeyword, right: PlannedKeyword): number =>
  right.impact - left.impact || left.keywordId.localeCompare(right.keywordId);

export const roomFirst = <T extends { room: boolean }>(
  placements: readonly T[],
): T[] => [
  ...placements.filter((placement) => placement.room),
  ...placements.filter((placement) => !placement.room),
];

export function planPlacements(
  keywords: readonly PlannedKeyword[],
  budget: FieldBudget,
): PlacementPlan {
  const left = new Map(budget);
  const freeFor = (placement: ActionPlacement): number =>
    left.get(placement.field) ?? placement.free;
  const planned = new Map<string, ActionPlacement[]>();
  for (const keyword of [...keywords].sort(byImpact)) {
    let spent = false;
    const placements = keyword.placements.map((placement) => {
      if (!placement.room) return placement;
      const free = freeFor(placement);
      if (!spent && placement.needs <= free) {
        spent = true;
        left.set(placement.field, free - placement.needs);
        return { ...placement, free };
      }
      return { ...placement, free, room: placement.needs <= free };
    });
    planned.set(keyword.keywordId, roomFirst(placements));
  }
  return { planned, left };
}
