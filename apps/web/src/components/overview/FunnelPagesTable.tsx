"use client";

import { useMemo } from "react";
import { flexRender, useTable } from "@tanstack/react-table";
import { useQueryState } from "nuqs";
import type {
  Store,
  StoreFunnelPage,
  StoreFunnelPageRange,
  StoreFunnelSource,
} from "@asobeast/shared";
import { dataTableFeatures } from "@/components/data-table/table-features";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  funnelPageRows,
  hasReportedRatio,
  hasSplitPages,
  pagesPeriod,
  sourceClause,
} from "@/lib/funnel-pages";
import { funnelPageSourceParser } from "@/lib/search-params";
import { numericProps } from "@/lib/table/column-visibility";
import { FunnelPageSourceSelect } from "./FunnelPageSourceSelect";
import { funnelPageColumns } from "./funnel-page-columns";

const BLOCK = "border-t border-border px-(--card-spacing) py-3";
const HEADING_ID = "product-pages";
const NOTE = "text-dense text-muted-foreground";

const RATIO_NOTE = [
  "vs default reads each page against the default product page, which shows",
  "100%. Apple names a page for only part of the traffic, so the pages do",
  "not add up to the figures in this card.",
].join(" ");

const CAPTION =
  "Product pages with their product page views, Get taps, conversion and" +
  " conversion against the default page";

const DAYS =
  "Conversion per page is Get taps over product page views, not over" +
  " impressions. The figures cover";

const NO_RATIO_NOTE = [
  "The default product page has no conversion to compare with in these days,",
  "so vs default shows a dash. Apple names a page for only part of the",
  "traffic, so the pages do not add up to the figures in this card.",
].join(" ");

const NO_SOURCE_NOTE =
  "A page marked Not split by traffic source has days from before traffic" +
  " sources were stored, so it has no figures for one source alone. Its" +
  " figures for all traffic are in the All traffic view.";

export function FunnelPagesTable({
  pages,
  pagesRange,
  completeThrough,
  store,
  country,
}: {
  pages: readonly StoreFunnelPage[] | undefined;
  pagesRange: StoreFunnelPageRange | undefined;
  completeThrough: string | null;
  store: Store;
  country: string | null;
}) {
  const [rawSource, setSource] = useQueryState(
    "pagesSource",
    funnelPageSourceParser,
  );
  const split = hasSplitPages(pages);
  const source: StoreFunnelSource = split ? rawSource : "all";
  const rows = funnelPageRows(pages, source);
  const columns = useMemo(() => funnelPageColumns(store), [store]);
  const table = useTable({
    features: dataTableFeatures,
    data: rows,
    columns,
    getRowId: (row) => row.title,
  });
  const scope =
    country === null ? " in all markets" : ` in ${country.toUpperCase()}`;
  if (rows.length === 0) return null;
  const clause = sourceClause(source);
  const hasUnsplit = rows.some((row) => row.figures === "noSource");
  return (
    <section className={BLOCK}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          id={HEADING_ID}
          className="scroll-mt-20 text-heading text-foreground"
        >
          Product pages
        </h3>
        {split ? (
          <FunnelPageSourceSelect
            value={source}
            onValueChange={(next) => void setSource(next, { history: "push" })}
          />
        ) : null}
      </div>
      <Table
        density="compact"
        scrollLabel="Product pages table"
        scrollFocus="overflow"
      >
        <TableCaption className="sr-only">
          {`${CAPTION}${scope}${clause}.`}
        </TableCaption>
        <TableHeader>
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  scope="col"
                  {...numericProps(header.column)}
                >
                  {flexRender(
                    header.column.columnDef.header,
                    header.getContext(),
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {table.getRowModel().rows.map((row) => (
            <TableRow key={row.id}>
              {row.getVisibleCells().map((cell) => (
                <TableCell key={cell.id} {...numericProps(cell.column)}>
                  {flexRender(cell.column.columnDef.cell, cell.getContext())}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className={NOTE}>
        {`${DAYS} ${pagesPeriod(pagesRange, completeThrough)}${scope}${clause}.`}
      </p>
      <p className={NOTE}>
        {hasReportedRatio(rows) ? RATIO_NOTE : NO_RATIO_NOTE}
      </p>
      {hasUnsplit ? <p className={NOTE}>{NO_SOURCE_NOTE}</p> : null}
    </section>
  );
}
