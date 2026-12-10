import {
  type ActionPlacement,
  countChars,
  contentWordsOf,
  freeChars,
  isFormOfPresent,
  type MetadataField,
  type MetadataFieldAudit,
  tokenize,
} from '@asobeast/shared';

export interface PlannedKeyword {
  keywordId: string;
  impact: number;
  marketOrder?: string;
  placements: readonly ActionPlacement[];
}

export type FieldBudget = ReadonlyMap<MetadataField, number>;

export type PlannedWords = ReadonlyMap<MetadataField, ReadonlySet<string>>;

export interface MarketPlan {
  chars: FieldBudget;
  words: PlannedWords;
}

export interface PlacementPlan {
  planned: Map<string, ActionPlacement[]>;
  left: MarketPlan;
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
    fields.map((field) => [field.field, freeChars(field.limit, field.chars)]),
  );
}

export const openPlan = (
  fields: readonly MetadataFieldAudit[],
): MarketPlan => ({
  chars: budgetOf(fields),
  words: new Map(),
});

const byImpact = (left: PlannedKeyword, right: PlannedKeyword): number =>
  right.impact - left.impact ||
  (left.marketOrder ?? '').localeCompare(right.marketOrder ?? '') ||
  left.keywordId.localeCompare(right.keywordId);

export const roomFirst = <T extends { room: boolean }>(
  placements: readonly T[],
): T[] => [
  ...placements.filter((placement) => placement.room),
  ...placements.filter((placement) => !placement.room),
];

const isPlanned = (word: string, planned: ReadonlySet<string>): boolean =>
  planned.has(word) || isFormOfPresent(word, planned);

const repeatFields = (field: MetadataField): readonly MetadataField[] => {
  if (SHARED_WORD_FIELDS.includes(field)) return SHARED_WORD_FIELDS;
  return OWN_WORD_FIELDS.includes(field) ? [field] : [];
};

const joinsText = (placement: ActionPlacement): boolean =>
  placement.needs > countChars(placement.words);

class FieldPlan {
  private readonly left: Map<MetadataField, number>;
  private readonly words: Map<MetadataField, Set<string>>;

  constructor(start: MarketPlan) {
    this.left = new Map(start.chars);
    this.words = new Map(
      [...start.words].map(([field, words]) => [field, new Set(words)]),
    );
  }

  get state(): MarketPlan {
    return { chars: this.left, words: this.words };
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
    contentWordsOf(placement.words).forEach((word) => words.add(word));
    this.words.set(placement.field, words);
  }
}

function withoutPlannedWords(
  placement: ActionPlacement,
  plan: FieldPlan,
): ActionPlacement | null {
  const planned = plan.plannedNear(placement.field);
  const tokens = tokenize(placement.words);
  if (
    !contentWordsOf(placement.words).some((word) => isPlanned(word, planned))
  ) {
    return placement;
  }
  const fresh = tokens.filter((token) => !isPlanned(token, planned));
  if (
    placement.field !== LIST_FIELD ||
    contentWordsOf(fresh.join(' ')).length === 0
  ) {
    return null;
  }
  const words = fresh.join(',');
  const separator = joinsText(placement) ? SEPARATOR_CHARS : 0;
  const needs = countChars(words) + separator;
  return { ...placement, words, needs, room: needs <= plan.freeFor(placement) };
}

function fitted(placement: ActionPlacement, plan: FieldPlan): ActionPlacement {
  const needs = plan.costOf(placement);
  const free = plan.freeFor(placement);
  return { ...placement, needs, free, room: needs <= free };
}

function plannedFor(
  placements: readonly ActionPlacement[],
  plan: FieldPlan,
): ActionPlacement[] {
  const shaped = placements.map((placement) => fitted(placement, plan));
  const reserved = shaped.find((placement) => placement.room);
  if (!reserved) return shaped;
  plan.spend(reserved);
  return [reserved];
}

export function planPlacements(
  keywords: readonly PlannedKeyword[],
  start: MarketPlan,
): PlacementPlan {
  const plan = new FieldPlan(start);
  const planned = new Map<string, ActionPlacement[]>();
  for (const keyword of [...keywords].sort(byImpact)) {
    const clean = keyword.placements.flatMap(
      (placement) => withoutPlannedWords(placement, plan) ?? [],
    );
    planned.set(keyword.keywordId, plannedFor(clean, plan));
  }
  return { planned, left: plan.state };
}
