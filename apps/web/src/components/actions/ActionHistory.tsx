import type { ActionEventItem } from "@asobeast/shared";
import { formatMoment } from "@/lib/format";
import { useViewerZone } from "@/lib/use-viewer-zone";
import { historyEntries } from "./action-history";

export function ActionHistory({ events }: { events: ActionEventItem[] }) {
  const zone = useViewerZone();
  if (events.length === 0) {
    return (
      <p className="text-body text-muted-foreground">
        No history recorded yet.
      </p>
    );
  }

  return (
    <ol className="flex list-none flex-col gap-3 p-0">
      {historyEntries(events, zone).map((entry) => (
        <li key={entry.id} className="flex flex-col gap-0.5">
          <span className="text-body font-medium">
            {entry.label}
            {entry.detail ? (
              <span className="font-normal text-muted-foreground">
                {" "}
                · {entry.detail}
              </span>
            ) : null}
          </span>
          <span className="text-caption text-muted-foreground">
            <time dateTime={entry.date}>{formatMoment(entry.date, zone)}</time>{" "}
            · {entry.actor}
          </span>
        </li>
      ))}
    </ol>
  );
}
