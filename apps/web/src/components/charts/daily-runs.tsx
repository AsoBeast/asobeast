import type { DailyRuns } from "@asobeast/shared";

export const NO_DAILY_RUN = "No daily run that day";

export function missedDays(runs: DailyRuns | undefined): ReadonlySet<string> {
  return new Set(
    (runs?.days ?? [])
      .filter((day) => day.state === "missed")
      .map((day) => day.date),
  );
}

export function newestMissed(missed: ReadonlySet<string>): string | undefined {
  return [...missed].sort().at(-1);
}

export function NoDailyRunNote({
  day,
  missed,
}: {
  day: string;
  missed: ReadonlySet<string> | undefined;
}) {
  if (!missed?.has(day)) return null;
  return (
    <p className="max-w-64 border-t border-border/50 pt-1.5 text-muted-foreground">
      <span>{NO_DAILY_RUN}</span>
    </p>
  );
}
