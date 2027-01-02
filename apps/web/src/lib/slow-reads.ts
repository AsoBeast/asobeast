import type { Query, QueryClient, QueryKey } from "@tanstack/react-query";
import { answerOf } from "@/lib/api";
import { busyRetryNote } from "@/lib/query-retry";

const SLOW_AFTER_MS = 10_000;
const SLOW_NOTE = "Still loading. This is taking longer than usual.";

interface RunningRead {
  attempt: number;
  refusals: number;
  slowAt: number;
  busy: { until: number; note: string } | null;
}

export interface SlowReadNotes {
  subscribe: (onChange: () => void) => () => void;
  read: () => string | null;
}

const startedReads = new WeakMap<Query, RunningRead>();

const isFirstRead = ({ state }: Query): boolean =>
  state.status === "pending" && state.fetchStatus === "fetching";

function busyWaitOf(query: Query, now: number): RunningRead["busy"] {
  const seconds = answerOf(query.state.fetchFailureReason)?.retryAfterSeconds;
  return seconds
    ? { until: now + seconds * 1000, note: busyRetryNote(seconds) }
    : null;
}

function runningRead(query: Query, now: number): RunningRead {
  const attempt = query.state.errorUpdateCount;
  const started = startedReads.get(query);
  const known = started?.attempt === attempt ? started : undefined;
  const refusals = query.state.fetchFailureCount;
  const read = {
    attempt,
    refusals,
    slowAt: known?.slowAt ?? now + SLOW_AFTER_MS,
    busy: known?.refusals === refusals ? known.busy : busyWaitOf(query, now),
  };
  startedReads.set(query, read);
  return read;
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
  let note: string | null = null;

  const observe = (now: number): RunningRead[] => {
    const queries = roots.flatMap((queryKey) => cache.findAll({ queryKey }));
    for (const query of queries) {
      if (query.state.fetchStatus === "idle") startedReads.delete(query);
    }
    return queries.filter(isFirstRead).map((query) => runningRead(query, now));
  };

  return {
    read: () => note,
    subscribe: (onChange) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const update = () => {
        clearTimeout(timer);
        const now = Date.now();
        const reads = observe(now);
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
