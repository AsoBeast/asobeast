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

const sharesWord = (left: string, right: string): boolean => {
  const words = wordsOf(right);
  return [...wordsOf(left)].some((word) => words.has(word));
};

interface Group<T> {
  lead: T;
  ids: ReadonlySet<string>;
}

function joins<T extends ThemeCandidate>(
  candidate: T,
  ids: ReadonlySet<string>,
  group: Group<T>,
): boolean {
  const inner = within(ids, group.ids);
  const outer = within(group.ids, ids);
  return (
    (inner && outer) ||
    ((inner || outer) && sharesWord(candidate.theme, group.lead.theme))
  );
}

export function collapseThemes<T extends ThemeCandidate>(
  candidates: readonly T[],
): T[] {
  const groups: Group<T>[] = [];
  const stored: Group<T>[] = [];
  for (const candidate of [...candidates].sort(byStrength)) {
    const ids = new Set(candidate.reviewIds);
    if (!groups.some((group) => joins(candidate, ids, group))) {
      groups.push({ lead: candidate, ids });
    } else if (candidate.held) {
      stored.push({ lead: candidate, ids });
    }
  }
  const joinedBy = ({ lead, ids }: Group<T>) =>
    groups.filter((group) => joins(lead, ids, group));
  const nameOf = (group: Group<T>): T =>
    group.lead.held
      ? group.lead
      : (stored.find((entry) => {
          const joined = joinedBy(entry);
          return joined.length === 1 && joined[0] === group;
        })?.lead ?? group.lead);
  return groups.map(nameOf);
}
