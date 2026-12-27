import {
  isStopword,
  normalizeText,
  tokenize,
  type AuditFactorResult,
  type AuditRecommendation,
  type TrackedKeywordItem,
} from "@asobeast/shared";

const KEYWORD_FIELD_CHECK = "keyword-field-";
const MOVES_FIELD_WORDS = "subtitle-keyword";
const UNNAMED_FIX = "A fix from the audit";

const inKeywordField = ({ source }: TrackedKeywordItem): boolean =>
  source === "KEYWORD_FIELD";

export interface FieldKeywords {
  total: number;
  ids: ReadonlySet<string>;
  terms: readonly string[];
  givesAway: (words: readonly string[]) => boolean;
}

const wordSets = (
  keywords: readonly TrackedKeywordItem[],
): ReadonlySet<string>[] => keywords.map(({ text }) => new Set(tokenize(text)));

const heldByOne = (
  words: readonly string[],
  keywords: readonly ReadonlySet<string>[],
): boolean =>
  keywords.some((keyword) => words.every((word) => keyword.has(word)));

export function fieldKeywords(
  keywords: readonly TrackedKeywordItem[],
): FieldKeywords {
  const hidden = keywords.filter(inKeywordField);
  const shown = keywords.filter(
    (keyword) => keyword.active && !inKeywordField(keyword),
  );
  const shownWords = new Set(shown.flatMap(({ text }) => tokenize(text)));
  const hiddenWords = hidden
    .flatMap(({ text }) => tokenize(text))
    .filter((word) => !shownWords.has(word) && !isStopword(word));
  const hiddenSets = wordSets(hidden);
  const shownSets = wordSets(shown);
  return {
    total: hidden.filter(({ active }) => active).length,
    ids: new Set(hidden.map(({ keywordId }) => keywordId)),
    terms: [
      ...new Set([
        ...hidden.map(({ text }) => normalizeText(text)),
        ...hiddenWords,
      ]),
    ],
    givesAway: (words) =>
      words.length > 0 &&
      heldByOne(words, hiddenSets) &&
      !heldByOne(words, shownSets),
  };
}

export const withoutPrivate = <T extends { keywordId: string }>(
  rows: readonly T[],
  { ids }: FieldKeywords,
): T[] => rows.filter(({ keywordId }) => !ids.has(keywordId));

const QUOTED = /[\u201c"]([^\u201c\u201d"]+)[\u201d"]/g;

const quotedIn = (text: string): string[][] =>
  [...text.matchAll(QUOTED)].map(([, quoted]) => tokenize(quoted));

function quotesPrivate(
  { label, fix = "" }: PrintedFix,
  { terms, givesAway }: FieldKeywords,
): boolean {
  const words = ` ${normalizeText(`${label} ${fix}`)} `;
  return (
    terms.some((term) => words.includes(` ${term} `)) ||
    [label, fix]
      .map(quotedIn)
      .some((quotes) => [...quotes, quotes.flat()].some(givesAway))
  );
}

export type PrintedFix = Pick<
  AuditRecommendation,
  "factorId" | "checkId" | "label" | "fix" | "impact" | "effort" | "lift"
>;

const withoutSentences = ({
  factorId,
  checkId,
  label,
  impact,
  effort,
  lift,
}: AuditRecommendation): PrintedFix => ({
  factorId,
  checkId,
  label,
  impact,
  effort,
  lift,
});

export function printedFix(
  fix: AuditRecommendation,
  factors: readonly AuditFactorResult[],
  hidden: FieldKeywords,
): PrintedFix {
  const printed =
    fix.checkId === MOVES_FIELD_WORDS ? withoutSentences(fix) : fix;
  if (
    !fix.checkId.startsWith(KEYWORD_FIELD_CHECK) &&
    !quotesPrivate(printed, hidden)
  ) {
    return printed;
  }
  const factor = factors.find(({ id }) => id === fix.factorId);
  const check = factor?.checks.find(({ id }) => id === fix.checkId);
  const names = new Set([factor?.label, check?.label].filter(Boolean));
  return {
    ...withoutSentences(fix),
    label: [...names].join(": ") || UNNAMED_FIX,
  };
}
