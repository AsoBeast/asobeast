import { useId } from "react";
import {
  CHANGE_FIELD_LABELS,
  type AppAnnotationItem,
  type ChangeEventItem,
} from "@asobeast/shared";
import { ChangeValue } from "@/components/changes/ChangeValue";
import { FeedDay } from "@/components/layout/feed-row";
import { formatDayMonth } from "@/lib/format";
import { localizedLabel } from "@/lib/localizations";
import { timelineOf, type TimelineEntry } from "./compare-timeline";

const ROW =
  "grid grid-cols-[3.5rem_minmax(0,1fr)] items-baseline gap-x-3 border-b border-border-subtle py-2 text-dense last:border-b-0";

function ChangeLine({ change }: { change: ChangeEventItem }) {
  return (
    <span className="flex min-w-0 flex-col gap-0.5">
      <span className="font-medium">
        {localizedLabel(CHANGE_FIELD_LABELS[change.field], change.localization)}
      </span>
      <span className="min-w-0 break-words text-muted-foreground">
        <ChangeValue event={change} dense />
      </span>
    </span>
  );
}

function AnnotationLine({ annotation }: { annotation: AppAnnotationItem }) {
  return (
    <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
      <bdi className="font-medium wrap-anywhere">{annotation.label}</bdi>
      {annotation.tag ? (
        <span className="text-label text-faint-foreground">
          {annotation.tag}
        </span>
      ) : null}
    </span>
  );
}

const entryKey = (entry: TimelineEntry): string =>
  entry.kind === "change" ? entry.change.id : entry.annotation.id;

export function CompareTimeline({
  changes,
  annotations,
}: {
  changes: readonly ChangeEventItem[];
  annotations: readonly AppAnnotationItem[];
}) {
  const headingId = useId();
  const entries = timelineOf(changes, annotations);
  return (
    <section
      aria-labelledby={headingId}
      className="flex min-w-0 flex-col gap-2"
    >
      <h3 id={headingId} className="text-label font-semibold">
        Between these days
      </h3>
      {entries.length === 0 ? (
        <p className="text-dense text-faint-foreground">
          No listing change or annotation between these days.
        </p>
      ) : (
        <ul className="flex flex-col">
          {entries.map((entry) => (
            <li key={entryKey(entry)} className={ROW}>
              <FeedDay>{formatDayMonth(entry.day)}</FeedDay>
              {entry.kind === "change" ? (
                <ChangeLine change={entry.change} />
              ) : (
                <AnnotationLine annotation={entry.annotation} />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
