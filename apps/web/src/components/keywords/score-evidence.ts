import type { TrackedKeywordItem } from "@asobeast/shared";
import { difficultyLevel } from "@/lib/grade";
import {
  hasFloorAnswer,
  isScoreOutdated,
  scoreValue,
  shownScore,
} from "@/lib/keyword-scores";
import {
  difficultySignalLines,
  lowerConfidenceLines,
  popularitySignalLines,
} from "./score-signals";

export function popularityEvidence(row: TrackedKeywordItem) {
  const value = scoreValue(row, "traffic");
  return {
    value,
    label: "Popularity",
    metric: "popularity",
    provenance: row.scoreProvenance,
    details: popularitySignalLines(
      row.scoreSignals ?? null,
      row.scoreProvenance?.source,
      value,
    ),
    outdated: isScoreOutdated(row),
    floorAnswer: hasFloorAnswer(row),
  } as const;
}

function difficultyLines(
  row: TrackedKeywordItem,
  value: number | null,
): string[] {
  const level = difficultyLevel(shownScore(value));
  const lines = difficultySignalLines(row.scoreSignals ?? null);
  return level === null ? lines : [`Level: ${level}`, ...lines];
}

export function difficultyEvidence(row: TrackedKeywordItem) {
  const value = scoreValue(row, "difficulty");
  return {
    value,
    label: "Difficulty",
    keywordId: row.keywordId,
    metric: "difficulty",
    provenance: row.scoreProvenance,
    details: difficultyLines(row, value),
    outdated: isScoreOutdated(row),
  } as const;
}

export function opportunityEvidence(row: TrackedKeywordItem) {
  return {
    value: scoreValue(row, "opportunity"),
    label: "Opportunity",
    metric: "opportunity",
    emphasize: true,
    lowerConfidence: hasFloorAnswer(row),
    details: lowerConfidenceLines("opportunity", row.scoreSignals ?? null),
  } as const;
}
