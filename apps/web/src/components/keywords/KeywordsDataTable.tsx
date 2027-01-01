"use client";

import { flexRender, type Table as TableInstance } from "@tanstack/react-table";
import type { TrackedKeywordItem } from "@asobeast/shared";
import { DataTableFooter } from "@/components/data-table/DataTableFooter";
import { FilteredEmpty } from "@/components/data-table/FilteredEmpty";
import { useRowWindow } from "@/components/data-table/useRowWindow";
import { keywordTableCaption } from "./keyword-caption";
import type { KeywordTableFeatures } from "./keyword-table-features";
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { isNumericColumn } from "@/lib/table/column-visibility";
import { ariaSort } from "@/lib/table/sorting";
import { cn } from "@/lib/utils";

const STICKY_COLUMNS: Record<string, string | undefined> = {
  select: "sticky left-0 z-10 w-10 min-w-10 bg-inherit",
  keyword: "sticky left-10 z-10 bg-inherit",
  actions: "md:sticky md:right-0 md:z-10 md:bg-inherit md:pl-0!",
};

export function KeywordsDataTable({
  table,
  chartedSet,
  emptyBody,
  onClearFilters,
  resetKey,
}: {
  table: TableInstance<KeywordTableFeatures, TrackedKeywordItem>;
  chartedSet: ReadonlySet<string>;
  emptyBody?: string;
  onClearFilters: () => void;
  resetKey?: string;
}) {
  const rows = table.getRowModel().rows;
  const { scrollRef, measureElement, before, after, visible } = useRowWindow(
    rows,
    resetKey,
  );
  const columnCount = table.getVisibleFlatColumns().length;
  const playInstalls = table
    .getAllLeafColumns()
    .some((column) => column.id === "acquisitions");
  const shown = (id: string) => table.getColumn(id)?.getIsVisible() === true;

  return (
    <Table
      containerRef={scrollRef}
      containerClassName="@container/keywords max-h-[70svh] overflow-y-auto rounded-lg border bg-card"
      className="[&_td]:md:px-3 [&_td]:md:keywords-snug:px-2.5 [&_td]:md:keywords-tight:px-2 [&_td]:md:keywords-cramped:px-1.5 [&_th]:md:px-3 [&_th]:md:keywords-snug:px-2.5 [&_th]:md:keywords-tight:px-2 [&_th]:md:keywords-cramped:px-1.5 keywords-cramped:[&_[data-sort-idle]]:hidden"
      aria-rowcount={rows.length + (rows.length > 0 ? 2 : 1)}
    >
      <TableCaption className="sr-only">
        {keywordTableCaption({
          added: shown("added"),
          playInstalls,
          competitors: shown("competitors"),
          insights: shown("insights"),
          totals: rows.length > 0,
        })}
      </TableCaption>
      <TableHeader className="sticky top-0 z-20">
        {table.getHeaderGroups().map((headerGroup) => (
          <TableRow key={headerGroup.id}>
            {headerGroup.headers.map((header) => (
              <TableHead
                key={header.id}
                aria-sort={ariaSort(header.column.getIsSorted())}
                numeric={isNumericColumn(header.column.columnDef.meta)}
                className={cn(
                  "max-md:whitespace-normal",
                  header.column.id === "actions" && "w-0",
                  STICKY_COLUMNS[header.column.id],
                )}
              >
                {header.isPlaceholder
                  ? null
                  : flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
              </TableHead>
            ))}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={columnCount}>
              <FilteredEmpty
                title="No keywords match these filters"
                body={emptyBody}
                onClear={onClearFilters}
              />
            </TableCell>
          </TableRow>
        ) : null}
        {before > 0 ? (
          <tr aria-hidden>
            <td colSpan={columnCount} style={{ height: before }} />
          </tr>
        ) : null}
        {visible.map(({ index, row }) => (
          <TableRow
            key={row.id}
            ref={measureElement}
            data-index={index}
            aria-rowindex={index + 2}
            data-state={row.getIsSelected() ? "selected" : undefined}
            data-charted={chartedSet.has(row.id) || undefined}
            className={cn(
              "group/row",
              "data-[charted]:bg-accent",
              !row.original.active && "text-muted-foreground",
            )}
          >
            {row.getVisibleCells().map((cell) => (
              <TableCell
                key={cell.id}
                numeric={isNumericColumn(cell.column.columnDef.meta)}
                className={cn(STICKY_COLUMNS[cell.column.id])}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </TableCell>
            ))}
          </TableRow>
        ))}
        {after > 0 ? (
          <tr aria-hidden>
            <td colSpan={columnCount} style={{ height: after }} />
          </tr>
        ) : null}
      </TableBody>
      {rows.length > 0 ? (
        <DataTableFooter
          table={table}
          rowIndex={rows.length + 2}
          cellClassName={(id) => STICKY_COLUMNS[id]}
        />
      ) : null}
    </Table>
  );
}
