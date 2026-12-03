import {
  KEYWORD_FIELD_IMPORT_MAX_APPS,
  type KeywordFieldBulkImportResult,
  type StoreConnectionApp,
} from "@asobeast/shared";
import { pluralize } from "@/lib/format";

export interface KeywordFieldImportChoices {
  importable: StoreConnectionApp[];
  following: StoreConnectionApp[];
  outsideTeam: StoreConnectionApp[];
}

export function keywordFieldImportChoices(
  apps: StoreConnectionApp[],
): KeywordFieldImportChoices {
  const notFollowing = apps.filter((app) => app.followsKeywordFields === false);
  return {
    importable: notFollowing.filter((app) => app.state !== "unmatched"),
    following: apps.filter((app) => app.followsKeywordFields === true),
    outsideTeam: notFollowing.filter((app) => app.state === "unmatched"),
  };
}

export function bulkImportEmptyNote({
  following,
  outsideTeam,
}: KeywordFieldImportChoices): string {
  if (following.length > 0) {
    return outsideTeam.length > 0
      ? "Every App Store app in this team already imports its keyword fields."
      : "Every App Store app already imports its keyword fields.";
  }
  return outsideTeam.length > 0
    ? "No App Store app in this team to import."
    : "No App Store app to import yet. Add an App Store app first.";
}

export function keywordFieldImportSelectAll(
  importable: StoreConnectionApp[],
): string[] {
  return importable
    .slice(0, KEYWORD_FIELD_IMPORT_MAX_APPS)
    .map(({ appId }) => appId);
}

export function toggleKeywordFieldChoice(
  current: string[],
  importable: StoreConnectionApp[],
  appId: string,
  checked: boolean,
): string[] {
  const live = new Set(importable.map((app) => app.appId));
  const kept = current.filter((entry) => entry !== appId && live.has(entry));
  if (!checked || !live.has(appId)) return kept;
  return kept.length < KEYWORD_FIELD_IMPORT_MAX_APPS ? [...kept, appId] : kept;
}

export function bulkImportSelectAllLabel(count: number): string {
  return count > KEYWORD_FIELD_IMPORT_MAX_APPS
    ? `Select the first ${KEYWORD_FIELD_IMPORT_MAX_APPS} (of ${count})`
    : `Select all (${count})`;
}

export function bulkImportSubmitLabel(count: number): string {
  return count === 0 ? "Import" : `Import ${pluralize(count, "app")}`;
}

export function bulkImportSummary(
  result: KeywordFieldBulkImportResult,
): string {
  const following = result.skipped.filter(
    (skip) => skip.reason === "following",
  ).length;
  const refused = result.skipped.length - following;
  const parts = [
    result.started.length > 0
      ? `Importing the keyword fields of ${pluralize(result.started.length, "app")}`
      : "No new import started",
    following > 0 ? `${pluralize(following, "app")} already importing` : null,
    refused > 0 ? `${pluralize(refused, "app")} no longer eligible` : null,
  ].filter((part): part is string => part !== null);
  return parts.join(", ");
}
