import {
  type ActionPlacement,
  countChars,
  isStopword,
  type MetadataField,
  type MetadataFieldAudit,
  tokenize,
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

const SEPARATOR_CHARS = 1;
const LIST_FIELD: MetadataField = 'keywordField';
const SHARED_WORD_FIELDS: readonly MetadataField[] = [
  'title',
  'subtitle',
  'keywordField',
];
const OWN_WORD_FIELDS: readonly MetadataField[] = ['shortDescription'];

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

const contentWords = (text: string): string[] =>
  tokenize(text).filter((token) => !isStopword(token));

const repeatFields = (field: MetadataField): readonly MetadataField[] => {
  if (SHARED_WORD_FIELDS.includes(field)) return SHARED_WORD_FIELDS;
  return OWN_WORD_FIELDS.includes(field) ? [field] : [];
};

const joinsText = (placement: ActionPlacement): boolean =>
  placement.needs > countChars(placement.words);

class FieldPlan {
  private readonly left: Map<MetadataField, number>;
  private readonly words = new Map<MetadataField, Set<string>>();

  constructor(budget: FieldBudget) {
    this.left = new Map(budget);
  }

  get budget(): FieldBudget {
    return this.left;
  }

  freeFor(placement: ActionPlacement): number {
    return this.left.get(placement.field) ?? placement.free;
  }

  costOf(placement: ActionPlacement): number {
    const separator = this.words.has(placement.field) && !joinsText(placement);
    return placement.needs + (separator ? SEPARATOR_CHARS : 0);
  }

  plannedNear(field: MetadataField): Set<string> {
    return new Set(
      repeatFields(field).flatMap((entry) => [
        ...(this.words.get(entry) ?? []),
      ]),
    );
  }

  spend(placement: ActionPlacement): void {
    this.left.set(placement.field, placement.free - placement.needs);
    const words = this.words.get(placement.field) ?? new Set<string>();
    contentWords(placement.words).forEach((word) => words.add(word));
    this.words.set(placement.field, words);
  }
}

function withoutPlannedWords(
  placement: ActionPlacement,
  plan: FieldPlan,
): ActionPlacement | null {
  const planned = plan.plannedNear(placement.field);
  const tokens = tokenize(placement.words);
  if (!contentWords(placement.words).some((token) => planned.has(token))) {
    return placement;
  }
  const fresh = tokens.filter((token) => !planned.has(token));
  if (placement.field !== LIST_FIELD || fresh.every(isStopword)) return null;
  const words = fresh.join(',');
  const separator = joinsText(placement) ? SEPARATOR_CHARS : 0;
  return { ...placement, words, needs: countChars(words) + separator };
}

function plannedFor(
  placements: readonly ActionPlacement[],
  plan: FieldPlan,
): ActionPlacement[] {
  let spent = false;
  return placements.map((placement) => {
    if (!placement.room) return placement;
    const shaped = { ...placement, needs: plan.costOf(placement) };
    const free = plan.freeFor(shaped);
    const fits = shaped.needs <= free;
    if (!spent && fits) {
      spent = true;
      plan.spend({ ...shaped, free });
    }
    return { ...shaped, free, room: fits };
  });
}

export function planPlacements(
  keywords: readonly PlannedKeyword[],
  budget: FieldBudget,
): PlacementPlan {
  const plan = new FieldPlan(budget);
  const planned = new Map<string, ActionPlacement[]>();
  for (const keyword of [...keywords].sort(byImpact)) {
    const clean = keyword.placements.flatMap(
      (placement) => withoutPlannedWords(placement, plan) ?? [],
    );
    planned.set(keyword.keywordId, roomFirst(plannedFor(clean, plan)));
  }
  return { planned, left: plan.budget };
}
