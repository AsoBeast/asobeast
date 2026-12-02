import type { AppAnnotationItem, ChangeEventItem } from "@asobeast/shared";

export type TimelineEntry =
  | { kind: "change"; day: string; change: ChangeEventItem }
  | { kind: "annotation"; day: string; annotation: AppAnnotationItem };

const KIND_ORDER: Record<TimelineEntry["kind"], number> = {
  change: 0,
  annotation: 1,
};

export function timelineOf(
  changes: readonly ChangeEventItem[],
  annotations: readonly AppAnnotationItem[],
): TimelineEntry[] {
  return [
    ...changes.map((change) => ({
      kind: "change" as const,
      day: change.capturedAt.slice(0, 10),
      change,
    })),
    ...annotations.map((annotation) => ({
      kind: "annotation" as const,
      day: annotation.date.slice(0, 10),
      annotation,
    })),
  ].sort(
    (a, b) =>
      b.day.localeCompare(a.day) || KIND_ORDER[a.kind] - KIND_ORDER[b.kind],
  );
}
