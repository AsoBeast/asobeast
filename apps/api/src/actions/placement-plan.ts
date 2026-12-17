import {
  type ActionPlacement,
  countChars,
  contentWordsOf,
  freeChars,
  isFormOfPresent,
  type MetadataField,
  type MetadataFieldAudit,
  type PlacementBlock,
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

export const PLANNED_WORDS_BLOCK: PlacementBlock = 'repeats-planned-words';
export const FIELD_TAKEN_BLOCK: PlacementBlock = 'field-taken';

export interface PlacementPlan {
  planned: Map<string, ActionPlacement[]>;
  waits: Map<string, PlacementBlock>;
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
const SWAP_ORDER: readonly MetadataField[] = [
  'keywordField',
  'description',
  'shortDescription',
  'subtitle',
  'title',
];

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

  isUntouched(placement: ActionPlacement): boolean {
    return !this.words.has(placement.field);
  }

  spend(placement: ActionPlacement): void {
    this.left.set(
      placement.field,
      Math.max(0, placement.free - placement.needs),
    );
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
  const room = needs <= free;
  const { keeps, ...rest } = placement;
  return {
    ...rest,
    needs,
    free,
    room,
    ...(keeps && !room ? { keeps } : {}),
  };
}

const bySwapOrder = (left: ActionPlacement, right: ActionPlacement): number =>
  SWAP_ORDER.indexOf(left.field) - SWAP_ORDER.indexOf(right.field);

function reservedIn(
  offered: readonly ActionPlacement[],
  clean: readonly ActionPlacement[],
  plan: FieldPlan,
): ActionPlacement | undefined {
  const shaped = clean.map((placement) => fitted(placement, plan));
  const fullFields = new Set(
    offered.filter(({ room }) => !room).map(({ field }) => field),
  );
  return (
    shaped.find(({ room }) => room) ??
    shaped
      .filter(
        (placement) =>
          fullFields.has(placement.field) && plan.isUntouched(placement),
      )
      .sort(bySwapOrder)[0]
  );
}

export function planPlacements(
  keywords: readonly PlannedKeyword[],
  start: MarketPlan,
): PlacementPlan {
  const plan = new FieldPlan(start);
  const planned = new Map<string, ActionPlacement[]>();
  const waits = new Map<string, PlacementBlock>();
  for (const { keywordId, placements } of [...keywords].sort(byImpact)) {
    const clean = placements.flatMap(
      (placement) => withoutPlannedWords(placement, plan) ?? [],
    );
    const reserved = reservedIn(placements, clean, plan);
    if (reserved) plan.spend(reserved);
    else {
      waits.set(
        keywordId,
        clean.length > 0 ? FIELD_TAKEN_BLOCK : PLANNED_WORDS_BLOCK,
      );
    }
    planned.set(keywordId, reserved ? [reserved] : []);
  }
  return { planned, waits, left: plan.state };
}
