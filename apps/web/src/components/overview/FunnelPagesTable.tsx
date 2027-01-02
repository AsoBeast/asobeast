"use client";

import { useMemo } from "react";
import { flexRender, useTable } from "@tanstack/react-table";
import type {
  Store,
  StoreFunnelPage,
  StoreFunnelPageRange,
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
  pagesPeriod,
} from "@/lib/funnel-pages";
import { numericProps } from "@/lib/table/column-visibility";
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
  const rows = funnelPageRows(pages);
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
  return (
    <section className={BLOCK}>
      <h3 id={HEADING_ID} className="scroll-mt-20 text-heading text-foreground">
        Product pages
      </h3>
      <Table
        density="compact"
        scrollLabel="Product pages table"
        scrollFocus="overflow"
      >
        <TableCaption className="sr-only">{`${CAPTION}${scope}.`}</TableCaption>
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
        {`${DAYS} ${pagesPeriod(pagesRange, completeThrough)}${scope}.`}
      </p>
      <p className={NOTE}>
        {hasReportedRatio(rows) ? RATIO_NOTE : NO_RATIO_NOTE}
      </p>
    </section>
  );
}
