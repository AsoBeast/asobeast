import {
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
  FirstRunStatus,
  TrackedKeywordItem,
} from "@asobeast/shared";
import { getFirstRun } from "@/lib/api";
import { keywordsPollInterval } from "@/lib/keyword-checks";
import { appKeys, collectingNow, FIRST_RUN_POLL_MS } from "@/lib/queries";

export const FAST_POLLS = 40;
export const LONG_QUEUE_POLL_MS = 60_000;
export const FIGURES_MAX_AGE_MS = 5 * 60_000;

export interface ReportProgress {
  firstRun: FirstRunStatus;
  quietPolls: number;
}

interface Figure<T = unknown> {
  queryKey: QueryKey;
  read: () => Promise<T>;
}

export const figureOf = <T, K extends QueryKey>(
  options: FetchQueryOptions<T, Error, T, K>,
): Figure<T> => ({
  queryKey: options.queryKey,
  read: () => new QueryClient().fetchQuery({ ...options, gcTime: 0 }),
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
): number | false {
  if (!data) return false;
  const quietPolls = status === "error" ? 0 : data.quietPolls;
  if (quietPolls + errorUpdateCount < FAST_POLLS) return FIRST_RUN_POLL_MS;
  if (collectingNow(data.firstRun)) return LONG_QUEUE_POLL_MS;
  return keywordsPollInterval(keywords, dataUpdateCount + errorUpdateCount);
}

async function actionsRan(
  client: QueryClient,
  { queryKey, read }: Figure<ActionListResult>,
): Promise<boolean> {
  const shown = client.getQueryData<ActionListResult>(queryKey);
  return (
    shown !== undefined && shown.generatedAt !== (await read()).generatedAt
  );
}

const outOfDate = (client: QueryClient, figures: readonly Figure[]): boolean =>
  figures.some(({ queryKey }) => {
    const state = client.getQueryState(queryKey);
    return (
      state?.data !== undefined &&
      (state.isInvalidated ||
        Date.now() - state.dataUpdatedAt > FIGURES_MAX_AGE_MS)
    );
  });

async function readTogether(
  client: QueryClient,
  figures: readonly Figure[],
): Promise<(readonly [QueryKey, unknown])[]> {
  await Promise.allSettled(
    figures.map(
      ({ queryKey }) => client.getQueryCache().find({ queryKey })?.promise,
    ),
  );
  const answers = await Promise.allSettled(
    figures
      .filter(({ queryKey }) => client.getQueryData(queryKey) !== undefined)
      .map(async ({ queryKey, read }) => [queryKey, await read()] as const),
  );
  return answers.map((answer) => {
    if (answer.status === "rejected") throw answer.reason;
    return answer.value;
  });
}

const progressReader =
  (
    id: string,
    figures: readonly Figure[],
    actions: Figure<ActionListResult>,
  ): QueryFunction<ReportProgress> =>
  async ({ client, queryKey, signal }) => {
    const previous = client.getQueryData<ReportProgress>(queryKey);
    const firstRun = await getFirstRun(id);
    if (!previous) {
      return { firstRun, quietPolls: firstRun.complete ? FAST_POLLS : 0 };
    }
    const moved =
      firstRunMoved(previous.firstRun, firstRun) ||
      (await actionsRan(client, actions));
    const quietPolls = moved ? 0 : previous.quietPolls + 1;
    if (!moved && !outOfDate(client, figures)) return { firstRun, quietPolls };

    const answers = await readTogether(client, figures);
    const movedMeanwhile = firstRunMoved(firstRun, await getFirstRun(id));
    if (movedMeanwhile) return { ...previous, quietPolls: 0 };
    if (!signal.aborted) {
      notifyManager.batch(() => {
        for (const [figure, data] of answers) client.setQueryData(figure, data);
      });
    }
    return { firstRun, quietPolls };
  };

export const reportProgressOptions = (
  id: string,
  figures: readonly Figure[],
  actions: Figure<ActionListResult>,
) =>
  queryOptions({
    queryKey: appKeys.reportProgress(id),
    queryFn: progressReader(id, figures, actions),
  });
