import type { KeywordCoverageRow, MetadataField } from "@asobeast/shared";
import { screenshotTextMark } from "./screenshot-text-marks";

export const COVERAGE_SECTION_ID = "keyword-coverage";

export const FIELD_ORDER: MetadataField[] = [
  "title",
  "subtitle",
  "shortDescription",
  "keywordField",
  "description",
];

export interface FieldCoverage {
  field: MetadataField;
  covered: number | null;
}

export function presentFields(
  rows: readonly KeywordCoverageRow[],
): MetadataField[] {
  const present = new Set(
    rows.flatMap((row) => row.fields.map((field) => field.field)),
  );
  return FIELD_ORDER.filter((field) => present.has(field));
}

export function coverageByField(
  rows: readonly KeywordCoverageRow[],
): FieldCoverage[] {
  return presentFields(rows).map((field) => {
    const entries = rows.map((row) =>
      row.fields.filter((entry) => entry.field === field),
    );
    const covered = entries.filter((found) =>
      found.some((entry) => entry.covered),
    ).length;
    const unread = entries.flat().some((entry) => entry.unread === true);
    return { field, covered: covered === 0 && unread ? null : covered };
  });
}

export function screenshotTextCovered(
  rows: readonly KeywordCoverageRow[],
): number {
  return rows.filter((row) => screenshotTextMark(row) === "covered").length;
}

export function uncoveredRows(
  rows: readonly KeywordCoverageRow[],
): KeywordCoverageRow[] {
  return rows.filter((row) => row.uncovered);
}

const isCovered = (row: KeywordCoverageRow): boolean =>
  row.wordsSplit === true || row.fields.some((field) => field.covered);

export function coveredRows(
  rows: readonly KeywordCoverageRow[],
): KeywordCoverageRow[] {
  return rows.filter(isCovered);
}

export function unreadRows(
  rows: readonly KeywordCoverageRow[],
): KeywordCoverageRow[] {
  return rows.filter(
    (row) =>
      !isCovered(row) && row.fields.some((field) => field.unread === true),
  );
}
