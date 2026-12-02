"use client";

import { useDeferredValue, useEffect, useRef } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { PortfolioAppInsight, PortfolioGroup } from "@asobeast/shared";
import { useQueryStates } from "nuqs";
import { ColumnMenu } from "@/components/data-table/ColumnMenu";
import { FilteredEmpty } from "@/components/data-table/FilteredEmpty";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { storeLabel } from "@/lib/format";
import {
  appFoldersOptions,
  portfolioInsightsOptions,
  portfolioOptions,
} from "@/lib/queries";
import { appListParsers } from "@/lib/search-params";
import { isWideOnlyColumn } from "@/lib/table/column-visibility";
import { useIsMobile } from "@/lib/use-is-mobile";
import { useNarrowerThan } from "@/lib/use-narrower-than";
import { AppsToolbar } from "./AppsToolbar";
import { PortfolioGrid } from "./PortfolioGrid";
import {
  PortfolioTable,
  usePortfolioTable,
  WIDE_COLUMNS_FROM_REM,
} from "./PortfolioTable";
import {
  filterRows,
  matchesQuery,
  sortRows,
  toRows,
  type PortfolioRow,
} from "./portfolio-rows";
import { useRangeHistory } from "./use-range-history";
import {
  APPS_HEADING_ID,
  APPS_PANEL,
  APPS_SECTION,
  PANEL_FOOTER,
} from "./layout-classes";

function AppsBody({
  table,
  rows,
  groups,
  insights,
  days,
}: {
  table: ReturnType<typeof usePortfolioTable> | null;
  rows: PortfolioRow[];
  groups: PortfolioGroup[];
  insights: ReadonlyMap<string, PortfolioAppInsight>;
  days: number;
}) {
  if (table === null) {
    return <PortfolioGrid rows={rows} groups={groups} insights={insights} />;
  }
  return (
    <>
      <PortfolioTable table={table} />
      <p className={PANEL_FOOTER}>
        {`Trend, ${days}d and Moved cover the last ${days} days, the range chosen above. The bar beside In top 10 splits every keyword by rank.`}
      </p>
    </>
  );
}

export function AppsDashboard() {
  const { data } = useSuspenseQuery(portfolioOptions);
  const { data: insights } = useSuspenseQuery(portfolioInsightsOptions);
  const foldersRead = useQuery(appFoldersOptions);
  const folders = foldersRead.data;
  const foldersLoaded = foldersRead.isSuccess;
  const refetchFolders = foldersRead.refetch;
  const { days, history } = useRangeHistory();
  const [{ q, sort, dir, view, store, folder }, setList] =
    useQueryStates(appListParsers);
  const query = useDeferredValue(q);

  const missingFromCache =
    foldersLoaded &&
    folders !== undefined &&
    folder !== null &&
    folder !== "none" &&
    !folders.some((item) => item.id === folder);

  const refreshedForRef = useRef<string | null>(null);

  useEffect(() => {
    if (!missingFromCache || folder === null) {
      refreshedForRef.current = null;
      return;
    }
    if (refreshedForRef.current === folder) return;
    refreshedForRef.current = folder;
    let cancelled = false;
    void refetchFolders().then((result) => {
      if (
        !cancelled &&
        result.isSuccess &&
        !result.data.some((item) => item.id === folder)
      ) {
        void setList({ folder: null }, { history: "replace" });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [missingFromCache, folder, refetchFolders, setList]);

  const insightById = new Map(
    insights.apps.map((insight) => [insight.appId, insight]),
  );
  const rangeById = new Map(
    (history.apps ?? []).map((range) => [range.appId, range]),
  );
  const listed = data.apps.filter(
    (app) =>
      (store === null || app.store === store) &&
      (folder === null ||
        (folder === "none" ? !app.folderId : app.folderId === folder)),
  );
  const tableRows = listed
    .filter((app) => matchesQuery(app, query))
    .map((app) => ({
      app,
      insight: insightById.get(app.id),
      range: rangeById.get(app.id),
      days,
    }));
  const table = usePortfolioTable(tableRows);
  const [section, narrow] = useNarrowerThan(WIDE_COLUMNS_FROM_REM);
  const phone = useIsMobile();
  const dropsWideColumns = narrow && !phone;
  const menuColumns = table
    .getAllLeafColumns()
    .filter(
      (column) =>
        !(dropsWideColumns && isWideOnlyColumn(column.columnDef.meta)),
    );
  const cardRows = sortRows(
    filterRows(toRows(listed), query),
    { sort, dir },
    insightById,
  );

  const tabular = view === "table";
  const frame = tabular ? APPS_PANEL : APPS_SECTION;
  const empty = cardRows.length === 0;

  return (
    <section
      ref={section}
      aria-labelledby={APPS_HEADING_ID}
      className={frame.section}
    >
      <div className={frame.header}>
        <h2 id={APPS_HEADING_ID} className="text-heading">
          Apps
        </h2>
        <div className="flex flex-wrap items-center gap-2">
          <AppsToolbar
            columns={tabular ? <ColumnMenu columns={menuColumns} /> : null}
          />
        </div>
      </div>
      {failedRead(foldersRead) ? (
        <div className="mb-3">
          <InlineQueryError
            message="Could not load folders."
            read={foldersRead}
          />
        </div>
      ) : null}
      {empty ? (
        <FilteredEmpty
          title={
            q === "" && store !== null
              ? `No ${storeLabel(store)} apps`
              : q === "" && folder !== null
                ? folder === "none"
                  ? "No uncategorized apps"
                  : "No apps in this folder"
                : `No apps match "${q}"`
          }
          onClear={() => void setList({ q: null, store: null, folder: null })}
        />
      ) : (
        <AppsBody
          table={tabular ? table : null}
          rows={cardRows}
          groups={data.groups}
          insights={insightById}
          days={days}
        />
      )}
    </section>
  );
}
