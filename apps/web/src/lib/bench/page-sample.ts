export interface PageSample {
  ttfbMs: number;
  readyMs: number;
  apiRequests: number;
  apiBytes: number;
  browserApiRequests: number;
  repeatedPaths: string[];
  documentBytes: number;
  longTasks: number;
  longTaskMs: number;
  domNodes: number;
}

type NumericField = Exclude<keyof PageSample, "repeatedPaths">;

const NUMERIC_FIELDS: readonly NumericField[] = [
  "ttfbMs",
  "readyMs",
  "apiRequests",
  "apiBytes",
  "browserApiRequests",
  "documentBytes",
  "longTasks",
  "longTaskMs",
  "domNodes",
];

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
}

export function medianSample(samples: PageSample[]): PageSample {
  if (samples.length === 0)
    throw new Error("no page samples to take a median of");
  const byReady = [...samples].sort((a, b) => a.readyMs - b.readyMs);
  const middle = byReady[Math.floor((byReady.length - 1) / 2)];
  const numbers = Object.fromEntries(
    NUMERIC_FIELDS.map((field) => [
      field,
      median(samples.map((sample) => sample[field])),
    ]),
  ) as Record<NumericField, number>;
  return { ...numbers, repeatedPaths: middle.repeatedPaths };
}

export function repeatedPaths(paths: Record<string, number>): string[] {
  return Object.entries(paths)
    .filter(([, count]) => count > 1)
    .map(([path]) => path)
    .sort();
}
