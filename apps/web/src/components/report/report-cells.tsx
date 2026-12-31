import {
  formatRankPosition,
  listsNoApps,
  NO_APPS_LABEL,
  NO_APPS_SENTENCE,
} from "@asobeast/shared";
import { lastRankedLine } from "@/components/keywords/PositionReadout";
import { staleCheckLabel } from "@/components/keywords/stale-check";
import { GradedNumber } from "@/components/ui/graded";
import { grade, type GradeMetric } from "@/lib/grade";
import type { LostPosition } from "@/lib/keyword-checks";

export function Missing({ label }: { label: string }) {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden>—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

function NoApps() {
  return (
    <span title={NO_APPS_SENTENCE} className="pr-3">
      <span aria-hidden>{NO_APPS_LABEL}</span>
      <span className="sr-only">{`${NO_APPS_LABEL}: ${NO_APPS_SENTENCE}`}</span>
    </span>
  );
}

const UNDER_FIGURE = "pr-3 text-tick text-faint-foreground";

export function PositionFigure({
  position,
  depth,
  resultCount,
  lost = null,
  staleOn = null,
}: {
  position: number | null;
  depth: number | null;
  resultCount?: number | null;
  lost?: LostPosition | null;
  staleOn?: string | null;
}) {
  if (position === null && depth === null) {
    return <Missing label="Not checked yet" />;
  }
  const figure =
    position === null && listsNoApps(resultCount) ? (
      <NoApps />
    ) : (
      <GradedNumber
        value={
          depth === null
            ? String(position)
            : formatRankPosition(position, depth, resultCount)
        }
        grade={grade("position", position)}
        label="Position"
        aligned
      />
    );
  if (lost === null && staleOn === null) return figure;
  return (
    <span className="flex flex-col items-end leading-tight">
      {figure}
      {lost === null ? null : (
        <span
          title={lost.on ? lastRankedLine(lost.position, lost.on) : undefined}
          className={UNDER_FIGURE}
        >{`was #${lost.position}`}</span>
      )}
      {staleOn === null ? null : (
        <span className={UNDER_FIGURE}>{staleCheckLabel(staleOn)}</span>
      )}
    </span>
  );
}

export function ScoreFigure({
  metric,
  label,
  value,
}: {
  metric: GradeMetric;
  label: string;
  value: number | null;
}) {
  if (value === null) return <Missing label={`No ${label} yet`} />;
  const shown = Math.round(value);
  return (
    <GradedNumber
      value={String(shown)}
      grade={grade(metric, shown)}
      label={label}
      aligned
    />
  );
}

export function AppName({
  name,
  note,
}: {
  name: string | null;
  note: string | null;
}) {
  return (
    <>
      <span dir="auto">{name ?? "Untitled app"}</span>
      {note === null ? null : (
        <span className="text-muted-foreground">{` (${note})`}</span>
      )}
    </>
  );
}
