export const COMPETITOR_SECTION = {
  tracked: "competitors.tracked",
  standing: "competitors.standing",
  shelf: "competitors.shelf",
  gaps: "competitors.gaps",
  discovery: "competitors.discovery",
  matrix: "competitors.matrix",
} as const;

export const COMPETITOR_SECTIONS: readonly string[] =
  Object.values(COMPETITOR_SECTION);
