import { createColumnHelper } from "@tanstack/react-table";
import type { Store } from "@asobeast/shared";
import type { DataTableFeatures } from "@/components/data-table/table-features";
import { FUNNEL_GETS_LABEL, formatConversion, formatCount } from "@/lib/funnel";
import {
  hasPageFigures,
  missingRatioReason,
  type FunnelPageRow as Row,
} from "@/lib/funnel-pages";

const columnHelper = createColumnHelper<DataTableFeatures, Row>();

const NO_CONVERSION = "No product page views";
const NOT_REPORTED = "Not reported by Apple";

function Dash({ label }: { label: string }) {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden>—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function funnelPageColumns(store: Store) {
  return columnHelper.columns([
    columnHelper.accessor("title", {
      id: "title",
      header: "Page",
      cell: ({ row }) => (
        <span
          className="block max-w-40 truncate font-medium sm:max-w-48 xl:max-w-80"
          dir="auto"
          title={row.original.title}
        >
          {row.original.title}
        </span>
      ),
    }),
    columnHelper.accessor("pageViews", {
      id: "pageViews",
      header: "Product page views",
      meta: { label: "Product page views", numeric: true },
      cell: ({ row }) =>
        hasPageFigures(row.original) ? (
          <span className="numeric">{formatCount(row.original.pageViews)}</span>
        ) : (
          <Dash label={NOT_REPORTED} />
        ),
    }),
    columnHelper.accessor("gets", {
      id: "gets",
      header: FUNNEL_GETS_LABEL[store],
      meta: { label: FUNNEL_GETS_LABEL[store], numeric: true },
      cell: ({ row }) =>
        hasPageFigures(row.original) ? (
          <span className="numeric">{formatCount(row.original.gets)}</span>
        ) : (
          <Dash label={NOT_REPORTED} />
        ),
    }),
    columnHelper.accessor("conversion", {
      id: "conversion",
      header: "Conversion",
      meta: { label: "Conversion", numeric: true },
      cell: ({ row }) =>
        row.original.conversion === null ? (
          <Dash
            label={hasPageFigures(row.original) ? NO_CONVERSION : NOT_REPORTED}
          />
        ) : (
          <span className="numeric">
            {formatConversion(row.original.conversion)}
          </span>
        ),
    }),
    columnHelper.accessor("ratioPercent", {
      id: "ratioPercent",
      header: "vs default",
      meta: { label: "vs default", numeric: true },
      cell: ({ row }) =>
        row.original.ratioPercent === null ? (
          <Dash label={missingRatioReason(row.original.conversion)} />
        ) : (
          <span className="numeric">{`${row.original.ratioPercent}%`}</span>
        ),
    }),
  ]);
}
