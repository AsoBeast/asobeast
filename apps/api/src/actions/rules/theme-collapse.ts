export interface ThemeCandidate {
  theme: string;
  reviewIds: readonly string[];
  held: boolean;
}

const wordsOf = (theme: string): ReadonlySet<string> =>
  new Set(theme.split(' '));

const byStrength = (left: ThemeCandidate, right: ThemeCandidate): number =>
  wordsOf(right.theme).size - wordsOf(left.theme).size ||
  right.reviewIds.length - left.reviewIds.length ||
  left.theme.localeCompare(right.theme);

const within = (
  inner: ReadonlySet<string>,
  outer: ReadonlySet<string>,
): boolean => [...inner].every((id) => outer.has(id));

const nested = (
  left: ReadonlySet<string>,
  right: ReadonlySet<string>,
): boolean => within(left, right) || within(right, left);

const rephrases = (left: string, right: string): boolean =>
  nested(wordsOf(left), wordsOf(right));

interface Group<T> {
  lead: T;
  ids: ReadonlySet<string>;
  stored: T | null;
}

export function collapseThemes<T extends ThemeCandidate>(
  candidates: readonly T[],
): T[] {
  const groups: Group<T>[] = [];
  for (const candidate of [...candidates].sort(byStrength)) {
    const ids = new Set(candidate.reviewIds);
    const group = groups.find((entry) => nested(ids, entry.ids));
    if (!group) {
      groups.push({ lead: candidate, ids, stored: null });
    } else if (
      candidate.held &&
      group.stored === null &&
      rephrases(candidate.theme, group.lead.theme)
    ) {
      group.stored = candidate;
    }
  }
  return groups.map(({ lead, stored }) =>
    lead.held ? lead : (stored ?? lead),
  );
}
