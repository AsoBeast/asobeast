import { formatRating } from "./format";

export const GRADES = ["strong", "fair", "weak", "poor"] as const;
export type Grade = (typeof GRADES)[number];

export type GradePolarity = "higher-is-better" | "lower-is-better";

export interface GradeScale {
  polarity: GradePolarity;
  cuts: readonly [number, number, number];
}

export const GRADE_SCALES = {
  popularity: { polarity: "higher-is-better", cuts: [60, 40, 20] },
  difficulty: { polarity: "lower-is-better", cuts: [35, 55, 75] },
  opportunity: { polarity: "higher-is-better", cuts: [60, 35, 15] },
  position: { polarity: "lower-is-better", cuts: [3, 10, 30] },
  coverage: { polarity: "higher-is-better", cuts: [80, 50, 25] },
  rating: { polarity: "higher-is-better", cuts: [4.5, 4, 3.5] },
  audit: { polarity: "higher-is-better", cuts: [70, 55, 40] },
  relevance: { polarity: "higher-is-better", cuts: [80, 60, 40] },
} as const satisfies Record<string, GradeScale>;

export type GradeMetric = keyof typeof GRADE_SCALES;

export function grade(metric: GradeMetric, value: number | null): Grade | null {
  if (value === null) return null;
  const { polarity, cuts } = GRADE_SCALES[metric];
  const shown = metric === "rating" ? Number(formatRating(value)) : value;
  const index =
    polarity === "higher-is-better"
      ? cuts.findIndex((cut) => shown >= cut)
      : cuts.findIndex((cut) => shown <= cut);
  return index === -1 ? "poor" : GRADES[index];
}

export function gradeLabel(value: Grade): string {
  return value;
}

const DIFFICULTY_LEVELS = {
  strong: "Easy",
  fair: "Moderate",
  weak: "Hard",
  poor: "Very hard",
} as const satisfies Record<Grade, string>;

export type DifficultyLevel = (typeof DIFFICULTY_LEVELS)[Grade];

export function difficultyLevel(
  difficulty100: number | null,
): DifficultyLevel | null {
  const graded = grade("difficulty", difficulty100);
  return graded === null || difficulty100 === 0
    ? null
    : DIFFICULTY_LEVELS[graded];
}
