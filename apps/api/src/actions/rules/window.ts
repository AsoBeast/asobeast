export function dateDaysAgo(now: Date, days: number): string {
  return new Date(now.getTime() - days * 86_400_000).toISOString().slice(0, 10);
}

export function windowStart(now: Date, days: number): string {
  return dateDaysAgo(now, days - 1);
}

export function withinWindow<T extends { date: string }>(
  rows: readonly T[],
  now: Date,
  days: number,
): T[] {
  const start = windowStart(now, days);
  return rows.filter((row) => row.date >= start);
}

export const datesOf = (rows: readonly { date: string }[]): string[] =>
  rows.map(({ date }) => date);

export function dateBefore(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00.000Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10);
}

export const daysBetween = (from: string, to: string): number =>
  Math.round(
    (Date.parse(`${to}T00:00:00.000Z`) - Date.parse(`${from}T00:00:00.000Z`)) /
      86_400_000,
  );
