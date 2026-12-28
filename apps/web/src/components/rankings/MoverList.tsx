import type { ReactNode } from "react";
import Link from "next/link";
import { formatRankPosition } from "@asobeast/shared";
import { LIST_HEAD, LIST_ROW } from "@/components/layout/panel-classes";
import { DirectionArrow } from "@/components/ui/delta-chip";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  moverChange,
  type MoverChange,
  type MoverPeriod,
  type MoverRow,
} from "./mover-change";
import { EmptyState } from "@/components/ui/empty-state";

export const MOVER_COLUMNS =
  "grid grid-cols-[minmax(0,1fr)_auto_4.5rem] gap-3 px-2";

const BAR_REACH_PERCENT = 60;

const CHANGE_TONE: Record<MoverChange["kind"], string> = {
  up: "text-signal-up",
  added: "text-muted-foreground",
  new: "text-signal-up",
  down: "text-signal-down",
  lost: "text-signal-down",
};

function changeText(change: MoverChange): string {
  if (change.kind === "new" || change.kind === "added") return "new";
  if (change.kind === "lost") return "lost";
  return formatNumber(change.size);
}

const changeWay = (change: MoverChange): "up" | "down" =>
  change.kind === "up" || change.kind === "new" ? "up" : "down";

const fromText = (mover: MoverRow): string =>
  mover.fromDepth === null
    ? "New"
    : formatRankPosition(mover.from, mover.fromDepth, mover.fromResultCount);

function changeLabel(change: MoverChange, period: MoverPeriod): string {
  if (change.kind === "added") return "new keyword";
  if (change.kind === "new") return "started ranking";
  if (change.kind === "lost") return "dropped out of the results";
  return `${change.kind === "up" ? "up" : "down"} ${formatNumber(change.size)} ${period.within}`;
}

function MoverLine({
  mover,
  href,
  period,
  children,
}: {
  mover: MoverRow;
  href?: string;
  period: MoverPeriod;
  children: ReactNode;
}) {
  const change = moverChange(mover);
  const cells = (
    <>
      <span
        aria-hidden
        data-slot="mover-bar"
        className="absolute inset-y-1 left-0 rounded-md bg-chart-tint print:hidden"
        style={{ width: `${Math.round(change.share * BAR_REACH_PERCENT)}%` }}
      />
      <span className="relative flex min-w-0 items-center gap-2">
        {children}
      </span>
      <span className="numeric relative text-right whitespace-nowrap text-muted-foreground">
        <span>{`${fromText(mover)} → `}</span>
        <span className="font-medium text-foreground">
          {formatRankPosition(mover.to, mover.toDepth, mover.toResultCount)}
        </span>
      </span>
      <span
        className={cn(
          "numeric relative text-right font-medium whitespace-nowrap",
          CHANGE_TONE[change.kind],
        )}
      >
        <span aria-hidden className="inline-flex items-center gap-0.5">
          {change.kind === "added" ? null : (
            <DirectionArrow way={changeWay(change)} />
          )}
          <span>{changeText(change)}</span>
        </span>
        <span className="sr-only">{changeLabel(change, period)}</span>
      </span>
    </>
  );
  return href === undefined ? (
    <div
      className={cn(
        MOVER_COLUMNS,
        "relative min-h-9 items-center py-1 text-dense",
      )}
    >
      {cells}
    </div>
  ) : (
    <Link href={href} className={cn(MOVER_COLUMNS, LIST_ROW)}>
      {cells}
    </Link>
  );
}

export function MoverList<Mover extends MoverRow>({
  movers,
  period,
  empty,
  changeHeading = "Change",
  hrefOf,
  lead,
}: {
  movers: Mover[];
  period: MoverPeriod;
  empty: string;
  changeHeading?: string;
  hrefOf?: (mover: Mover) => string;
  lead: (mover: Mover) => ReactNode;
}) {
  if (movers.length === 0) {
    return <EmptyState title={empty} />;
  }
  return (
    <div className="flex flex-col gap-1">
      <div aria-hidden className={cn(MOVER_COLUMNS, LIST_HEAD)}>
        <span>Keyword</span>
        <span className="text-right">Position</span>
        <span className="text-right">{changeHeading}</span>
      </div>
      <ul className="flex flex-col">
        {movers.map((mover) => {
          const href = hrefOf?.(mover);
          return (
            <li key={href ?? mover.keywordId}>
              <MoverLine mover={mover} href={href} period={period}>
                {lead(mover)}
              </MoverLine>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
