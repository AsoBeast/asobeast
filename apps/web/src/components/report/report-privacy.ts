import {
  ACTION_RULES,
  isStopword,
  normalizeText,
  tokenize,
  withoutClaims,
  type ActionListResult,
  type ActionRule,
  type AuditFactorResult,
  type AuditRecommendation,
  type MetadataFieldAudit,
  type TrackedKeywordItem,
} from "@asobeast/shared";
import { actionKind } from "@/components/actions/action-waiting";
import type { Shortened } from "./report-lists";

const KEYWORD_FIELD_CHECK = "keyword-field-";
const MOVES_FIELD_WORDS = "subtitle-keyword";
const UNNAMED_FIX = "A fix from the audit";

const inKeywordField = ({ source }: TrackedKeywordItem): boolean =>
  source === "KEYWORD_FIELD";

export interface FieldKeywords {
  total: number;
  ids: ReadonlySet<string>;
  terms: readonly string[];
}

export function fieldKeywords(
  keywords: readonly TrackedKeywordItem[],
): FieldKeywords {
  const hidden = keywords.filter(inKeywordField);
  const shown = keywords.filter(
    (keyword) => keyword.active && !inKeywordField(keyword),
  );
  const shownTexts = new Set(shown.map(({ text }) => normalizeText(text)));
  const shownWords = new Set(shown.flatMap(({ text }) => tokenize(text)));
  const hiddenWords = hidden
    .flatMap(({ text }) => tokenize(text))
    .filter((word) => !shownWords.has(word) && !isStopword(word));
  const shortened = hidden
    .map(({ text }) => normalizeText(withoutClaims(text)))
    .filter((text) => text !== "" && !shownTexts.has(text));
  return {
    total: hidden.filter(({ active }) => active).length,
    ids: new Set(hidden.map(({ keywordId }) => keywordId)),
    terms: [
      ...new Set([
        ...hidden.map(({ text }) => normalizeText(text)),
        ...shortened,
        ...hiddenWords,
      ]),
    ],
  };
}

export const ONLY_PRIVATE =
  "The only keywords here come from your private keyword field.";

export const withoutPrivate = <T extends { keywordId: string }>(
  rows: readonly T[],
  { ids }: FieldKeywords,
): T[] => rows.filter(({ keywordId }) => !ids.has(keywordId));

function quotesPrivate(
  { label, fix = "" }: PrintedFix,
  { terms }: FieldKeywords,
): boolean {
  const words = ` ${normalizeText(`${label} ${fix}`)} `;
  return terms.some((term) => words.includes(` ${term} `));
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

export interface PrintedField extends Pick<
  MetadataFieldAudit,
  "field" | "chars" | "limit"
> {
  findings: number;
  messages: string[];
}

export function printedField({
  field,
  chars,
  limit,
  issues,
}: MetadataFieldAudit): PrintedField {
  return {
    field,
    chars,
    limit,
    findings: issues.length,
    messages:
      field === "keywordField"
        ? []
        : [...new Set(issues.map(({ message }) => message))],
  };
}

const SAID_ELSEWHERE: ReadonlySet<ActionRule> = new Set(["audit.fix_factor"]);

const SAYS_FUNNEL_FIGURES: ReadonlySet<ActionRule> = new Set([
  "conversion.investigate_drop",
  "listing.cpp_underperforms",
]);

export const NEXT_STEP_RULES = ACTION_RULES.filter(
  (rule) => !SAID_ELSEWHERE.has(rule) && !SAYS_FUNNEL_FIGURES.has(rule),
);

export interface NextStep {
  id: string;
  title: string;
  keyword: string | null;
}

export function nextSteps(
  { items, total }: Pick<ActionListResult, "items" | "total">,
  keywords: readonly TrackedKeywordItem[],
): Shortened<NextStep> {
  const listed = new Set(
    keywords
      .filter((keyword) => keyword.active && !inKeywordField(keyword))
      .map(({ keywordId }) => keywordId),
  );
  return {
    shown: items.map((item) => ({
      id: item.id,
      title: actionKind(item),
      keyword:
        item.scope.keywordId !== null && listed.has(item.scope.keywordId)
          ? item.scope.keywordText
          : null,
    })),
    total,
  };
}
