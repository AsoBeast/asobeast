import type {
  ActionItem,
  AppAuditResult,
  MetadataAuditResult,
  TrackedKeywordItem,
} from "@asobeast/shared";
import {
  ACTIONS,
  METADATA_AUDIT,
  PRIVATE_FIELD_WORD,
  utcDaysAgo,
} from "./fixtures.mts";

export const PRIVATE_REPORT_COOKIE = "e2e_private_report";

export const STOPPED_CHECKS_COOKIE = "e2e_stopped_checks";

const LAST_FINISHED_DAY = utcDaysAgo(3);

export const withStoppedChecks = (
  keywords: TrackedKeywordItem[],
): TrackedKeywordItem[] =>
  keywords.map((keyword) =>
    keyword.latestCheckedOn && keyword.latestCheckedOn > LAST_FINISHED_DAY
      ? { ...keyword, latestCheckedOn: LAST_FINISHED_DAY }
      : keyword,
  );

export const PRIVATE_NOTE = "Client asked to wait until renewal";
export const PRIVATE_NOMINATION = "Winter campaign nomination is a draft";
export const PRIVATE_FUNNEL_PAGE = "Unreleased spring page";

export const PRIVATE_WORDS = [
  PRIVATE_FIELD_WORD,
  PRIVATE_NOTE,
  PRIVATE_NOMINATION,
  PRIVATE_FUNNEL_PAGE,
];

export const PRIVATE_ACTIONS: ActionItem[] = ACTIONS.map((action) => ({
  ...action,
  status: "OPEN",
  priority: "high",
  note: PRIVATE_NOTE,
  evidence:
    action.evidence?.rule === "listing.cpp_underperforms"
      ? { ...action.evidence, pageTitle: PRIVATE_FUNNEL_PAGE }
      : action.evidence,
}));

export const AUDIT_ACTIONS_COOKIE = "e2e_audit_actions";

export const AUDIT_ACTIONS = PRIVATE_ACTIONS.filter(
  ({ rule }) => rule === "audit.fix_factor",
);

export const PRIVATE_METADATA_AUDIT: MetadataAuditResult = {
  ...METADATA_AUDIT,
  fields: METADATA_AUDIT.fields.map((field) =>
    field.field === "keywordField"
      ? {
          ...field,
          value: `${PRIVATE_FIELD_WORD},${PRIVATE_FIELD_WORD}`,
          chars: 19,
          issues: [
            {
              rule: "keyword-stuffing",
              severity: "warn",
              message: `"${PRIVATE_FIELD_WORD}" is repeated 2 times.`,
              offendingText: PRIVATE_FIELD_WORD,
            },
            {
              rule: "contains-generic-word",
              severity: "info",
              message: `Generic word "${PRIVATE_FIELD_WORD}" wastes characters.`,
              offendingText: PRIVATE_FIELD_WORD,
            },
          ],
        }
      : field,
  ),
};

export const withPrivateParts = (audit: AppAuditResult): AppAuditResult => ({
  ...audit,
  recommendations: {
    ...audit.recommendations,
    quickWins: [
      {
        factorId: "subtitle",
        checkId: "subtitle-keyword",
        label: "Use a keyword in the subtitle",
        detail: "The subtitle holds no keyword.",
        fix: `Move ${PRIVATE_FIELD_WORD} from the keyword field.`,
        lift: 9,
      },
      ...audit.recommendations.quickWins,
    ],
  },
  readiness: audit.readiness && {
    ...audit.readiness,
    items: audit.readiness.items.map((item) =>
      item.id === "nominations"
        ? { ...item, detail: PRIVATE_NOMINATION }
        : item,
    ),
  },
});
