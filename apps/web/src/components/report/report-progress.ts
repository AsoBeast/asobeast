import {
  environmentManager,
  notifyManager,
  QueryClient,
  queryOptions,
  type FetchQueryOptions,
  type QueryFunction,
  type QueryKey,
  type QueryState,
} from "@tanstack/react-query";
import type {
  ActionListResult,
  AppAuditResult,
  FirstRunStatus,
  TrackedKeywordItem,
} from "@asobeast/shared";
import { getFirstRun } from "@/lib/api";
import { keywordsPollInterval } from "@/lib/keyword-checks";
import {
  appKeys,
  auditRunActive,
  collectingNow,
  FIRST_RUN_POLL_MS,
} from "@/lib/queries";
import { retryDelayFor, retryMissedTurn, retryOnce } from "@/lib/query-retry";

export const FAST_POLLS = 40;
export const LONG_QUEUE_POLL_MS = 60_000;
export const FIGURES_MAX_AGE_MS = 5 * 60_000;

export interface ReportProgress {
  firstRun: FirstRunStatus;
  quietPolls: number;
  failures: number;
}

interface Figure<T = unknown> {
  queryKey: QueryKey;
  read: (client: QueryClient) => Promise<T>;
}

interface FollowedRuns {
  actions: Figure<ActionListResult>;
  audit: Figure<AppAuditResult>;
}

const readers = new WeakMap<QueryClient, QueryClient>();

function readerBeside(client: QueryClient): QueryClient {
  const reader = readers.get(client) ?? new QueryClient();
  readers.set(client, reader);
  return reader;
}

const running = (client: QueryClient, queryKey: QueryKey) =>
  client.getQueryCache().find({ queryKey })?.promise;

export const figureOf = <T, K extends QueryKey>(
  options: FetchQueryOptions<T, Error, T, K>,
): Figure<T> => ({
  queryKey: options.queryKey,
  read: async (client) => {
    const reader = readerBeside(client);
    await Promise.allSettled([running(reader, options.queryKey)]);
    return reader.fetchQuery({
      ...options,
      networkMode: "always",
      staleTime: 0,
      gcTime: 0,
      retry: retryMissedTurn,
      retryDelay: retryDelayFor,
    });
  },
});

export function firstRunMoved(
  previous: FirstRunStatus,
  next: FirstRunStatus,
): boolean {
  return next.stages.some(({ stage, ready, total }) => {
    const before = previous.stages.find((row) => row.stage === stage);
    return before?.ready !== ready || before.total !== total;
  });
}

export function progressPollInterval(
  {
    data,
    status,
    dataUpdateCount,
    errorUpdateCount,
  }: Pick<
    QueryState<ReportProgress>,
    "data" | "status" | "dataUpdateCount" | "errorUpdateCount"
  >,
  keywords: readonly TrackedKeywordItem[] | undefined,
  awaited: boolean,
): number | false {
  const failed = status === "error";
  if (!data && !failed) return false;
  const quietPolls = awaited || failed ? 0 : (data?.quietPolls ?? 0);
  const failures = errorUpdateCount - (data?.failures ?? 0);
  if (quietPolls + failures < FAST_POLLS) return FIRST_RUN_POLL_MS;
  if (!data) return false;
  if (collectingNow(data.firstRun)) return LONG_QUEUE_POLL_MS;
  return keywordsPollInterval(keywords, dataUpdateCount + errorUpdateCount);
}

async function actionsRan(
  client: QueryClient,
  { queryKey, read }: Figure<ActionListResult>,
): Promise<boolean> {
  const shown = client.getQueryData<ActionListResult>(queryKey);
  return (
    shown !== undefined &&
    shown.generatedAt !== (await read(client)).generatedAt
  );
}

async function auditFinished(
  client: QueryClient,
  { queryKey, read }: Figure<AppAuditResult>,
): Promise<boolean> {
  return (
    auditRunActive(client.getQueryData<AppAuditResult>(queryKey)) &&
    !auditRunActive(await read(client))
  );
}

const invalidated = (
  client: QueryClient,
  { queryKey }: Pick<Figure, "queryKey">,
) => {
  const state = client.getQueryState(queryKey);
  return state?.data !== undefined && state.isInvalidated;
};

export const awaitsFigures = (
  client: QueryClient,
  reads: Record<"audit", Pick<Figure, "queryKey">>,
): boolean =>
  Object.values(reads).some((read) => invalidated(client, read)) ||
  auditRunActive(client.getQueryData<AppAuditResult>(reads.audit.queryKey));

const outOfDate = (client: QueryClient, figures: readonly Figure[]): boolean =>
  figures.some((figure) => {
    const state = client.getQueryState(figure.queryKey);
    return (
      invalidated(client, figure) ||
      (state?.data !== undefined &&
        Date.now() - state.dataUpdatedAt > FIGURES_MAX_AGE_MS)
    );
  });

async function readTogether(client: QueryClient, figures: readonly Figure[]) {
  await Promise.allSettled(
    figures.map(({ queryKey }) => running(client, queryKey)),
  );
  const answers = await Promise.allSettled(
    figures
      .filter(({ queryKey }) => client.getQueryData(queryKey) !== undefined)
      .map(async ({ queryKey, read }) => {
        const before = client.getQueryState(queryKey);
        return { queryKey, before, data: await read(client) };
      }),
  );
  return answers.map((answer) => {
    if (answer.status === "rejected") throw answer.reason;
    return answer.value;
  });
}

async function changedMeanwhile(
  client: QueryClient,
  firstRun: FirstRunStatus,
  answers: Awaited<ReturnType<typeof readTogether>>,
): Promise<boolean> {
  return (
    firstRunMoved(firstRun, await getFirstRun(firstRun.appId)) ||
    answers.some(
      ({ queryKey, before }) => client.getQueryState(queryKey) !== before,
    )
  );
}

const progressReader =
  (
    id: string,
    figures: readonly Figure[],
    { actions, audit }: FollowedRuns,
  ): QueryFunction<ReportProgress> =>
  async ({ client, queryKey, signal }) => {
    const previous = client.getQueryData<ReportProgress>(queryKey);
    const failures = client.getQueryState(queryKey)?.errorUpdateCount ?? 0;
    const firstRun = await getFirstRun(id);
    const opened = {
      firstRun,
      failures,
      quietPolls: firstRun.complete ? FAST_POLLS : 0,
    };
    if (!previous && environmentManager.isServer()) return opened;

    const shown = previous ?? opened;
    const moved =
      firstRunMoved(shown.firstRun, firstRun) ||
      (await actionsRan(client, actions));
    const next = {
      firstRun,
      failures,
      quietPolls: moved ? 0 : shown.quietPolls + 1,
    };
    const upToDate =
      previous !== undefined &&
      !moved &&
      !outOfDate(client, figures) &&
      !(await auditFinished(client, audit));
    if (upToDate) return next;

    const answers = await readTogether(client, figures);
    if (await changedMeanwhile(client, firstRun, answers)) {
      return { ...shown, failures, quietPolls: 0 };
    }
    if (!signal.aborted) {
      notifyManager.batch(() => {
        for (const { queryKey, data } of answers) {
          client.setQueryData(queryKey, data);
        }
      });
    }
    return next;
  };

export const reportProgressOptions = (
  id: string,
  figures: readonly Figure[],
  runs: FollowedRuns,
) =>
  queryOptions<ReportProgress>({
    queryKey: appKeys.reportProgress(id),
    queryFn: progressReader(id, figures, runs),
    retry: environmentManager.isServer() ? false : retryOnce,
  });
