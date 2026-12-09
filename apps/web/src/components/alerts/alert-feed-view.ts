import type { AlertEventItem } from "@asobeast/shared";
import { EVENT_LABELS } from "@/components/settings/alert-event-copy";
import { isNewSince } from "@/lib/alerts-seen";
import { formatCountry, formatDate, momentDay } from "@/lib/format";
import { matchesSearch } from "@/lib/search-text";
import { dayBefore } from "@/lib/utc-day";

export interface DayGroup {
  key: string;
  label: string;
  events: AlertEventItem[];
}

function dayLabel(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === dayBefore(today, 1)) return "Yesterday";
  return formatDate(`${day}T00:00:00.000Z`);
}

export function dayGroups(
  events: readonly AlertEventItem[],
  now: number,
  zone: string,
): DayGroup[] {
  const today = momentDay(now, zone);
  const groups: DayGroup[] = [];
  for (const event of events) {
    const key = momentDay(event.occurredAt, zone);
    const last = groups.at(-1);
    if (last?.key === key) {
      last.events.push(event);
    } else {
      groups.push({ key, label: dayLabel(key, today), events: [event] });
    }
  }
  return groups;
}

function searchParts(event: AlertEventItem): string[] {
  return [
    event.sentence,
    EVENT_LABELS[event.event],
    event.appName ?? "",
    event.country ? formatCountry(event.country) : "",
  ];
}

export function searchEvents(
  events: readonly AlertEventItem[],
  query: string,
): AlertEventItem[] {
  if (query.trim() === "") return [...events];
  return events.filter((event) => matchesSearch(searchParts(event), query));
}

export interface FeedLede {
  figure: string | null;
  rest: string;
}

export function feedLede({
  events,
  seenAt,
  hasMore,
}: {
  events: readonly AlertEventItem[];
  seenAt: string | null;
  hasMore: boolean;
}): FeedLede {
  const orMore = hasMore ? " or more" : "";
  if (seenAt === null) {
    const noun = events.length === 1 && !hasMore ? "event" : "events";
    return {
      figure: `${events.length}${orMore} ${noun}`,
      rest: " in the last 30 days",
    };
  }
  const fresh = events.filter((event) =>
    isNewSince(event.occurredAt, seenAt),
  ).length;
  if (fresh === 0) {
    return { figure: null, rest: "Nothing new since your last visit" };
  }
  return {
    figure: `${fresh}${fresh === events.length ? orMore : ""} new`,
    rest: " since your last visit",
  };
}
