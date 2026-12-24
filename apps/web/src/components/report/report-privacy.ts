import type { AuditFactorResult, AuditRecommendation } from "@asobeast/shared";

const KEYWORD_FIELD_CHECK = "keyword-field-";
const MOVES_FIELD_WORDS = "subtitle-keyword";
const KEYWORD_FIELD_LABEL = "Keyword field";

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
): PrintedFix {
  if (fix.checkId.startsWith(KEYWORD_FIELD_CHECK)) {
    const check = factors
      .flatMap(({ checks }) => checks)
      .find(({ id }) => id === fix.checkId);
    return {
      ...withoutSentences(fix),
      label: check?.label ?? KEYWORD_FIELD_LABEL,
    };
  }
  return fix.checkId === MOVES_FIELD_WORDS ? withoutSentences(fix) : fix;
}
