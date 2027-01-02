"use client";

import { createColumnHelper } from "@tanstack/react-table";
import { formatRankPosition } from "@asobeast/shared";
import type { KeywordComparisonRow } from "@asobeast/shared";
import { AppIcon } from "@/components/AppIcon";
import { Badge } from "@/components/ui/badge";
import { positionChipClass } from "@/components/keywords/PositionReadout";
import { GradedNumber } from "@/components/ui/graded";
import { formatCountry } from "@/lib/format";
import { grade } from "@/lib/grade";
import { SortableHeader } from "@/components/data-table/SortableHeader";
import { versusOf, type Versus } from "@/lib/table/facets";
import { nullsLast } from "@/lib/table/sorting";
import { cn } from "@/lib/utils";
import type { DataTableFeatures } from "@/components/data-table/table-features";
import { isChecked } from "./comparison-checks";
import {
  headToHead,
  headToHeadText,
  keywordCountText,
  topTenCount,
  type HeadToHead,
} from "./comparison-totals";
import {
  comparisonScore,
  UNNAMED_COMPETITOR,
  type ComparisonScore,
} from "./comparison-scores";

interface MatrixCompetitor {
  id: string;
  name: string | null;
  iconUrl: string | null;
}

export const HIDDEN_COMPARISON_COLUMNS = { versus: false };

export interface MatrixScope {
  appId: string;
  multiMarket: boolean;
}

const POSITION_SORT = {
  sortFn: "basic",
  sortUndefined: "last",
  sortDescFirst: false,
} as const;

const SCORE_SORT = {
  sortFn: "basic",
  sortUndefined: "last",
  sortDescFirst: true,
} as const;

const columnHelper = createColumnHelper<
  DataTableFeatures,
  KeywordComparisonRow
>();

export function bestPosition(
  row: KeywordComparisonRow,
  competitorIds: readonly string[],
): number | null {
  const values = [
    row.you,
    ...competitorIds.map((cid) => row.positions[cid] ?? null),
  ];
  const found = values.filter((value): value is number => value !== null);
  return found.length > 0 ? Math.min(...found) : null;
}

const POSITION_SLOT = "inline-flex h-6 min-w-9 items-center justify-center";
const BEST_POSITION = "underline decoration-2 underline-offset-4";

export function PositionCell({
  value,
  best,
  checked = true,
}: {
  value: number | null;
  best: boolean;
  checked?: boolean;
}) {
  const graded = grade("position", value);
  if (!checked) {
    return (
      <span
        title="Not checked yet"
        className={cn(POSITION_SLOT, "text-muted-foreground")}
      >
        <span aria-hidden>—</span>
        <span className="sr-only">Not checked yet</span>
      </span>
    );
  }
  if (graded === null) {
    return (
      <span
        title="Not ranking"
        className={cn(POSITION_SLOT, "numeric text-muted-foreground")}
      >
        <span aria-hidden>{formatRankPosition(value)}</span>
        <span className="sr-only">Not ranking</span>
      </span>
    );
  }
  return (
    <GradedNumber
      value={formatRankPosition(value)}
      grade={graded}
      label="Position"
      marker={false}
      className={cn(positionChipClass(graded), best && BEST_POSITION)}
    />
  );
}

const SCORE_LABEL: Record<ComparisonScore, string> = {
  traffic: "Popularity",
  difficulty: "Difficulty",
};

function ScoreCell({
  row,
  score,
}: {
  row: KeywordComparisonRow;
  score: ComparisonScore;
}) {
  const { label, grade: graded } = comparisonScore(row, score);
  return (
    <GradedNumber
      value={label}
      grade={graded}
      label={SCORE_LABEL[score]}
      aligned
    />
  );
}

const SCORES: readonly ComparisonScore[] = ["traffic", "difficulty"];

const SCORE_ABBR: Record<ComparisonScore, string> = {
  traffic: "P",
  difficulty: "D",
};

function KeywordCell({
  row,
  scores,
  market,
  onOpenBreakdown,
}: {
  row: KeywordComparisonRow;
  scores: readonly ComparisonScore[];
  market: string | null;
  onOpenBreakdown: (keywordId: string, opener: HTMLElement) => void;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <span className="inline-flex max-w-full min-w-0 items-center gap-2 font-medium">
        <button
          type="button"
          title={row.text}
          aria-label={`${row.text}, why apps rank`}
          data-breakdown-keyword={row.keywordId}
          onClick={(event) =>
            onOpenBreakdown(row.keywordId, event.currentTarget)
          }
          className="min-w-0 max-w-32 truncate rounded-sm text-left font-medium underline decoration-muted-foreground decoration-dotted underline-offset-4 hover:decoration-foreground md:max-w-full"
        >
          {row.text}
        </button>
        {row.gap ? <Badge variant="flat">Gap</Badge> : null}
      </span>
      {market !== null || scores.length > 0 ? (
        <span className="flex items-center gap-2 text-caption text-muted-foreground">
          {market === null ? null : <MarketCell country={market} />}
          {scores.map((score) => (
            <span key={score}>
              <abbr aria-hidden title={SCORE_LABEL[score]}>
                {SCORE_ABBR[score]}
              </abbr>{" "}
              <ScoreCell row={row} score={score} />
            </span>
          ))}
        </span>
      ) : null}
    </div>
  );
}

function MarketCell({ country }: { country: string }) {
  const name = formatCountry(country);
  return (
    <span title={name} className="text-label text-faint-foreground">
      <span aria-hidden>{country.toUpperCase()}</span>
      <span className="sr-only">{name}</span>
    </span>
  );
}

const INLINE_HEADING_LIMIT = 3;

function CompetitorHeading({
  competitor,
  stacked,
}: {
  competitor: MatrixCompetitor;
  stacked: boolean;
}) {
  return (
    <span
      className={cn(
        "flex justify-end gap-x-2 gap-y-1",
        stacked ? "flex-col items-end md:w-20" : "items-center",
      )}
    >
      <span aria-hidden className="size-6 shrink-0">
        <AppIcon src={competitor.iconUrl} size={24} />
      </span>
      <span className="sr-only md:not-sr-only">
        <bdi
          className={cn(
            "block text-right",
            stacked
              ? "line-clamp-2 break-words whitespace-normal"
              : "max-w-40 truncate",
          )}
        >
          {competitor.name ?? UNNAMED_COMPETITOR}
        </bdi>
      </span>
    </span>
  );
}

const TOTAL_FIGURE = "font-medium text-foreground";

const shownRows = (
  rows: readonly { original: KeywordComparisonRow }[],
): KeywordComparisonRow[] => rows.map((row) => row.original);

function TopTenTotal({ count }: { count: number }) {
  return (
    <span className="whitespace-nowrap">
      <span className={TOTAL_FIGURE}>{String(count)}</span>{" "}
      <span>in top 10</span>
    </span>
  );
}

function HeadToHeadTotal({ totals }: { totals: HeadToHead }) {
  return (
    <span>
      <span
        aria-hidden
        className="flex flex-wrap justify-end gap-x-1 whitespace-nowrap"
      >
        <span>
          <span>You lead </span>
          <span className={TOTAL_FIGURE}>{String(totals.lead)}</span>
          <span>,</span>
        </span>
        <span>
          <span>trail </span>
          <span className={TOTAL_FIGURE}>{String(totals.trail)}</span>
        </span>
      </span>
      <span className="sr-only">{headToHeadText(totals)}</span>
    </span>
  );
}

export function comparisonColumns(
  competitors: readonly MatrixCompetitor[],
  onOpenBreakdown: (keywordId: string, opener: HTMLElement) => void,
  scope: MatrixScope,
) {
  const competitorIds = competitors.map((competitor) => competitor.id);
  const isBest = (row: KeywordComparisonRow, value: number | null) =>
    value !== null && value === bestPosition(row, competitorIds);

  return columnHelper.columns([
    columnHelper.accessor("country", {
      id: "market",
      sortFn: "text",
      sortDescFirst: false,
      meta: { label: "Market" },
      header: ({ column }) => <SortableHeader column={column} label="Market" />,
      cell: ({ row }) => <MarketCell country={row.original.country} />,
      filterFn: (row, id, country: string) =>
        row.getValue<string>(id) === country,
    }),
    columnHelper.accessor("text", {
      id: "keyword",
      sortFn: "text",
      sortDescFirst: false,
      enableHiding: false,
      header: ({ column }) => (
        <SortableHeader column={column} label="Keyword" />
      ),
      footer: ({ table }) => (
        <span>{keywordCountText(table.getRowModel().rows.length)}</span>
      ),
      cell: ({ row, table }) => (
        <KeywordCell
          row={row.original}
          onOpenBreakdown={onOpenBreakdown}
          market={
            scope.multiMarket && !table.getColumn("market")?.getIsVisible()
              ? row.original.country
              : null
          }
          scores={SCORES.filter(
            (score) => !table.getColumn(score)?.getIsVisible(),
          )}
        />
      ),
    }),
    columnHelper.accessor((row) => nullsLast(row.traffic), {
      id: "traffic",
      ...SCORE_SORT,
      meta: { label: "Popularity", numeric: true },
      header: ({ column }) => (
        <SortableHeader column={column} label="Popularity" />
      ),
      cell: ({ row }) => <ScoreCell row={row.original} score="traffic" />,
    }),
    columnHelper.accessor((row) => nullsLast(row.difficulty), {
      id: "difficulty",
      ...SCORE_SORT,
      meta: { label: "Difficulty", numeric: true },
      header: ({ column }) => (
        <SortableHeader column={column} label="Difficulty" />
      ),
      cell: ({ row }) => <ScoreCell row={row.original} score="difficulty" />,
    }),
    columnHelper.accessor((row) => nullsLast(row.you), {
      id: "you",
      ...POSITION_SORT,
      enableHiding: false,
      meta: { numeric: true },
      header: ({ column }) => <SortableHeader column={column} label="You" />,
      footer: ({ table }) => (
        <TopTenTotal
          count={topTenCount(shownRows(table.getRowModel().rows), scope.appId)}
        />
      ),
      cell: ({ row }) => (
        <PositionCell
          value={row.original.you}
          best={isBest(row.original, row.original.you)}
          checked={isChecked(row.original, scope.appId)}
        />
      ),
    }),
    ...competitors.map((competitor) =>
      columnHelper.accessor(
        (row) => nullsLast(row.positions[competitor.id] ?? null),
        {
          id: `c:${competitor.id}`,
          ...POSITION_SORT,
          enableHiding: false,
          meta: { numeric: true },
          footer: ({ table }) => (
            <HeadToHeadTotal
              totals={headToHead(
                shownRows(table.getRowModel().rows),
                scope.appId,
                competitor.id,
              )}
            />
          ),
          header: ({ column }) => (
            <SortableHeader
              column={column}
              title={competitor.name ?? UNNAMED_COMPETITOR}
              label={
                <CompetitorHeading
                  competitor={competitor}
                  stacked={competitors.length > INLINE_HEADING_LIMIT}
                />
              }
            />
          ),
          cell: ({ row }) => {
            const value = row.original.positions[competitor.id] ?? null;
            return (
              <PositionCell
                value={value}
                best={isBest(row.original, value)}
                checked={isChecked(row.original, competitor.id)}
              />
            );
          },
        },
      ),
    ),
    columnHelper.accessor(
      (row) =>
        versusOf(
          row.you,
          competitorIds.map((cid) => row.positions[cid] ?? null),
        ) ?? undefined,
      {
        id: "versus",
        enableHiding: false,
        enableSorting: false,
        filterFn: (row, id, versus: Versus) =>
          row.getValue<Versus | undefined>(id) === versus,
      },
    ),
  ]);
}
