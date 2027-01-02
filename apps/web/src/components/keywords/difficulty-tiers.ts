import type {
  KeywordDifficulty,
  KeywordDifficultySignal,
  KeywordDifficultyTier,
} from "@asobeast/shared";
import { KEYWORD_DIFFICULTY_SIGNALS } from "@asobeast/shared";
import { pluralize } from "@/lib/format";

const SIGNAL_LINES: Record<KeywordDifficultySignal, string> = {
  titleGap: "Fewer than 3 of the top 10 titles use this phrase.",
  weakCompetitors: "At least 3 of the top 10 have fewer than 1,000 ratings.",
  activeMarket:
    "At least 2 of the top 10 were released in the 12 months before this score.",
};

const weakestOf = ({ weakestApp }: KeywordDifficultyTier) =>
  weakestApp === null
    ? null
    : {
        title: weakestApp.title,
        ratings: pluralize(weakestApp.ratingCount, "rating"),
      };

const labelOf = ({ top, apps }: KeywordDifficultyTier) =>
  apps < top ? `Top ${top} (${pluralize(apps, "app")})` : `Top ${top}`;

export const difficultyTierRows = ({ tiers }: KeywordDifficulty) =>
  tiers.map((tier) => ({
    label: labelOf(tier),
    value: tier.difficulty100,
    weakest: weakestOf(tier),
  }));

export const difficultyTierLines = ({
  signals,
  entryDifficulty100,
  scoreOutdated,
}: KeywordDifficulty): string[] => [
  ...(scoreOutdated ? ["Tiers use the current formula."] : []),
  ...(entryDifficulty100 === undefined
    ? []
    : [`Without the leading brand, difficulty is ${entryDifficulty100}.`]),
  ...KEYWORD_DIFFICULTY_SIGNALS.filter((signal) =>
    signals.includes(signal),
  ).map((signal) => SIGNAL_LINES[signal]),
];
