import type {
  KeywordFieldBulkImportResult,
  StoreConnectionApp,
} from "@asobeast/shared";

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

const appCount = (count: number): string =>
  `${count} ${count === 1 ? "app" : "apps"}`;

export function bulkImportSubmitLabel(count: number): string {
  return count === 0 ? "Import" : `Import ${appCount(count)}`;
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
      ? `Importing the keyword fields of ${appCount(result.started.length)}`
      : "No new import started",
    following > 0 ? `${appCount(following)} already imported` : null,
    refused > 0 ? `${appCount(refused)} no longer eligible` : null,
  ].filter((part): part is string => part !== null);
  return parts.join(", ");
}
