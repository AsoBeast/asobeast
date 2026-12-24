import { formatRankPosition } from "@asobeast/shared";
import { GradedNumber } from "@/components/ui/graded";
import { grade, type GradeMetric } from "@/lib/grade";

export function Missing({ label }: { label: string }) {
  return (
    <span className="text-muted-foreground">
      <span aria-hidden>—</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

export function PositionFigure({
  position,
  depth,
  resultCount,
}: {
  position: number | null;
  depth: number | null;
  resultCount?: number | null;
}) {
  if (position === null && depth === null) {
    return <Missing label="Not checked yet" />;
  }
  return (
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
