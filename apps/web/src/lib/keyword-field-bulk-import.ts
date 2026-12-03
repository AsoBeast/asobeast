import {
  KEYWORD_FIELD_IMPORT_MAX_APPS,
  type KeywordFieldBulkImportResult,
  type StoreConnectionApp,
} from "@asobeast/shared";
import { pluralize } from "@/lib/format";

export interface KeywordFieldImportChoices {
  importable: StoreConnectionApp[];
  following: StoreConnectionApp[];
}

export function keywordFieldImportChoices(
  apps: StoreConnectionApp[],
): KeywordFieldImportChoices {
  return {
    importable: apps.filter((app) => app.followsKeywordFields === false),
    following: apps.filter((app) => app.followsKeywordFields === true),
  };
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
