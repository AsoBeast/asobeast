import type { MetadataAuditResult } from "@asobeast/shared";

export const METADATA_AUDIT_COOKIE = "e2e_metadata_audit";

export const UNLISTED_SUGGESTION_VARIANT = "unlisted-suggestion";
export const SUBTITLE_UNREAD_VARIANT = "subtitleUnread";

export const TITLE_OVER_LIMIT = "Focus Timer: Pomodoro and Deep Work Sessions";

const LINTED_FIELDS: MetadataAuditResult["fields"] = [
  {
    field: "title",
    value: TITLE_OVER_LIMIT,
    chars: TITLE_OVER_LIMIT.length,
    limit: 30,
    indexed: true,
    issues: [
      {
        rule: "over-limit",
        severity: "error",
        message: "The title is 14 characters over the limit.",
      },
    ],
  },
  {
    field: "subtitle",
    value: "Timer for focus timer sessions",
    chars: 30,
    limit: 30,
    indexed: true,
    issues: [
      {
        rule: "repeats-title-word",
        severity: "warn",
        message: "“timer” already appears in the title.",
      },
      {
        rule: "no-benefit",
        severity: "info",
        message: "The subtitle names no benefit.",
      },
    ],
  },
];

const withUnreadSubtitle = (
  audit: MetadataAuditResult,
): MetadataAuditResult => ({
  ...audit,
  fields: audit.fields.map((field) =>
    field.field === "subtitle"
      ? { ...field, value: null, chars: 0, unread: true }
      : field,
  ),
  coverage: audit.coverage.map((row) => {
    const fields = row.fields.map((status) =>
      status.field === "subtitle"
        ? { field: status.field, covered: false, unread: true }
        : status,
    );
    return {
      ...row,
      fields,
      uncovered: row.uncovered && !fields.some((status) => status.unread),
    };
  }),
});

export function metadataAuditVariant(
  variant: string | undefined,
  audit: MetadataAuditResult,
): MetadataAuditResult {
  if (variant === "empty") {
    return { ...audit, coverage: [], keywordFieldSuggestion: null };
  }
  if (variant === "issues") {
    return {
      ...audit,
      fields: [
        ...LINTED_FIELDS,
        ...audit.fields.filter(
          (field) => field.field !== "title" && field.field !== "subtitle",
        ),
      ],
    };
  }
  if (variant === "suggestion") {
    return {
      ...audit,
      keywordFieldSuggestion: {
        value: "habits",
        charactersUsed: 6,
        charactersLimit: 100,
        addedTerms: ["habits"],
      },
    };
  }
  if (variant === UNLISTED_SUGGESTION_VARIANT) {
    return {
      ...audit,
      keywordFieldSuggestion: {
        value: "habitude",
        charactersUsed: 8,
        charactersLimit: 100,
        addedTerms: ["habitude"],
        localization: "fr",
      },
    };
  }
  if (variant === SUBTITLE_UNREAD_VARIANT) return withUnreadSubtitle(audit);
  return audit;
}
