import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";
import { answerOf } from "@/lib/api";
import { busyRetryNote } from "@/lib/query-retry";

const SLOW_AFTER_MS = 10_000;
const SLOW_NOTE = "Still loading. This is taking longer than usual.";

interface RunningRead {
  slowAt: number;
  busy: { until: number; note: string } | null;
}

export interface SlowReadNotes {
  subscribe: (onChange: () => void) => () => void;
  read: () => string | null;
}

const isFirstRead = ({ state }: Query): boolean =>
  state.status === "pending" && state.fetchStatus === "fetching";

function busyWaitOf(query: Query, now: number): RunningRead["busy"] {
  const seconds = answerOf(query.state.fetchFailureReason)?.retryAfterSeconds;
  return seconds
    ? { until: now + seconds * 1000, note: busyRetryNote(seconds) }
    : null;
}

function noteFor(reads: readonly RunningRead[], now: number): string | null {
  const waiting = reads.find(({ busy }) => busy !== null && busy.until > now);
  if (waiting?.busy) return waiting.busy.note;
  return reads.some(({ slowAt }) => slowAt <= now) ? SLOW_NOTE : null;
}

function nextChangeAfter(
  reads: readonly RunningRead[],
  now: number,
): number | undefined {
  const moments = reads
    .flatMap(({ slowAt, busy }) => [slowAt, busy?.until ?? 0])
    .filter((moment) => moment > now);
  return moments.length === 0 ? undefined : Math.min(...moments);
}

export function slowReadNotes(
  client: QueryClient,
  roots: readonly QueryKey[],
): SlowReadNotes {
  const cache = client.getQueryCache();
  let running = new Map<string, RunningRead>();
  let note: string | null = null;

  const firstReads = () =>
    roots.flatMap((queryKey) =>
      cache.findAll({ queryKey, predicate: isFirstRead }),
    );

  const observe = (now: number) => {
    running = new Map(
      firstReads().map((query) => {
        const known = running.get(query.queryHash);
        return [
          query.queryHash,
          {
            slowAt: known?.slowAt ?? now + SLOW_AFTER_MS,
            busy: known?.busy ?? busyWaitOf(query, now),
          },
        ];
      }),
    );
  };

  return {
    read: () => note,
    subscribe: (onChange) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const update = () => {
        clearTimeout(timer);
        const now = Date.now();
        observe(now);
        const reads = [...running.values()];
        const next = nextChangeAfter(reads, now);
        if (next !== undefined) timer = setTimeout(update, next - now);
        const worded = noteFor(reads, now);
        if (worded === note) return;
        note = worded;
        onChange();
      };
      const stop = cache.subscribe(update);
      update();
      return () => {
        stop();
        clearTimeout(timer);
      };
    },
  };
}
