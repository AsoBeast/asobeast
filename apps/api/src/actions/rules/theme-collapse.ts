export interface ThemeCandidate {
  theme: string;
  reviewIds: readonly string[];
  held: boolean;
}

const wordCount = (theme: string): number => theme.split(' ').length;

const byStrength = (left: ThemeCandidate, right: ThemeCandidate): number =>
  Number(right.held) - Number(left.held) ||
  wordCount(right.theme) - wordCount(left.theme) ||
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

export function collapseThemes<T extends ThemeCandidate>(
  candidates: readonly T[],
): T[] {
  const kept: { candidate: T; ids: ReadonlySet<string> }[] = [];
  for (const candidate of [...candidates].sort(byStrength)) {
    const ids = new Set(candidate.reviewIds);
    if (kept.some((entry) => nested(ids, entry.ids))) continue;
    kept.push({ candidate, ids });
  }
  return kept.map((entry) => entry.candidate);
}
