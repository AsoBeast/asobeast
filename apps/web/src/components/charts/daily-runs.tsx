import type { DailyRuns } from "@asobeast/shared";

export const NO_DAILY_RUN = "No daily run that day";
export const RUN_PAST_MIDNIGHT =
  "The daily run finished after midnight UTC, so some keywords were checked the next day";

export function missedDays(runs: DailyRuns | undefined): ReadonlySet<string> {
  return new Set(
    (runs?.days ?? [])
      .filter((day) => day.state === "missed")
      .map((day) => day.date),
  );
}

export function partialDays(runs: DailyRuns | undefined): ReadonlySet<string> {
  return new Set(
    (runs?.days ?? [])
      .filter(
        ({ state, date, completedAt }) =>
          state === "ran" &&
          completedAt !== null &&
          completedAt.slice(0, 10) > date,
      )
      .map((day) => day.date),
  );
}

export function newestMissed(missed: ReadonlySet<string>): string | undefined {
  return [...missed].sort().at(-1);
}

export function dailyRunNote(
  day: string,
  missed: ReadonlySet<string> | undefined,
  partial: ReadonlySet<string> | undefined,
): string | null {
  if (missed?.has(day)) return NO_DAILY_RUN;
  if (partial?.has(day)) return RUN_PAST_MIDNIGHT;
  return null;
}

export function NoDailyRunNote({
  day,
  missed,
  partial,
}: {
  day: string;
  missed: ReadonlySet<string> | undefined;
  partial?: ReadonlySet<string>;
}) {
  const note = dailyRunNote(day, missed, partial);
  if (note === null) return null;
  return (
    <p className="max-w-64 border-t border-border/50 pt-1.5 text-muted-foreground">
      <span>{note}</span>
    </p>
  );
}
