import { addUtcDays, type ChangeEventItem } from "@asobeast/shared";

export function beforeLastUpdate(
  events: readonly ChangeEventItem[],
): string | null {
  const newest = events
    .filter((event) => !event.isCompetitor)
    .map((event) => event.capturedAt.slice(0, 10))
    .reduce<string | null>(
      (latest, day) => (latest === null || day > latest ? day : latest),
      null,
    );
  return newest === null ? null : addUtcDays(newest, -1);
}
