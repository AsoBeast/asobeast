import {
  formatRankPosition,
  type ComparedKeyword,
  type RankingsComparison,
} from "@asobeast/shared";
import { csvFilename, downloadCsv, toCsv } from "@/lib/csv";
import { COMPARE_LISTS } from "@/lib/search-params";
import { COMPARE_LIST_LABELS, listRows } from "./compare-lists";

const HEADERS = ["list", "keyword", "country", "from", "to", "new"];

const fromCell = (row: ComparedKeyword): string =>
  row.fromDepth === null
    ? ""
    : formatRankPosition(row.from, row.fromDepth, row.fromResultCount);

export function comparisonCsv(comparison: RankingsComparison): string {
  const rows = COMPARE_LISTS.flatMap((list) =>
    listRows(comparison, list).map((row) => [
      COMPARE_LIST_LABELS[list],
      row.text,
      row.country,
      fromCell(row),
      formatRankPosition(row.to, row.toDepth, row.toResultCount),
      row.isNew ? "yes" : "",
    ]),
  );
  return toCsv(HEADERS, rows);
}

export const comparisonFilename = (
  appId: string,
  comparison: RankingsComparison,
): string =>
  csvFilename(
    "rankings-compare",
    appId,
    comparison.from.day ?? comparison.from.requested,
    comparison.to.day ?? comparison.to.requested,
  );

export function exportComparison(
  appId: string,
  comparison: RankingsComparison,
): void {
  if (comparison.to.day === null) return;
  downloadCsv(comparisonFilename(appId, comparison), comparisonCsv(comparison));
}
