import {
  environmentManager,
  onlineManager,
  QueryClient,
  isServer,
  QueryObserver,
  type QueryKey,
} from "@tanstack/react-query";
import {
  afterEach,
  assert,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type {
  ActionListResult,
  AppAuditResult,
  AuditAiRunState,
  FirstRunStage,
  FirstRunStatus,
  TrackedKeywordItem,
} from "@asobeast/shared";
import { ApiError, getFirstRun } from "@/lib/api";
import { FIRST_RUN_POLL_MS } from "@/lib/queries";
import { retryDelayFor, shouldRetry } from "@/lib/query-retry";
import {
  awaitsFigures,
  FAST_POLLS,
  figureOf,
  FIGURES_MAX_AGE_MS,
  firstRunMoved,
  LONG_QUEUE_POLL_MS,
  progressPollInterval,
  reportProgressOptions,
} from "./report-progress";

vi.mock("@/lib/api", async (original) => ({
  ...(await original<typeof import("@/lib/api")>()),
  getFirstRun: vi.fn(),
}));

const TOTAL = 8;
const KEYWORDS: QueryKey = ["keywords"];
const SUMMARY: QueryKey = ["summary"];
const ACTIONS: QueryKey = ["actions"];
const AUDIT: QueryKey = ["audit"];

const stage = (name: FirstRunStage, ready: number, total = TOTAL) => ({
  stage: name,
  ready,
  total,
  complete: ready >= total,
  expectedBy: null,
});

const run = (rankings: number, scores = TOTAL): FirstRunStatus => ({
  appId: "app-1",
  complete: false,
  stages: [
    stage("rankings", rankings),
    stage("scores", scores),
    stage("history", 1, 7),
  ],
});

const actionsOf = (generatedAt: string): ActionListResult => ({
  items: [],
  total: 0,
  generatedAt,
});

const auditOf = (state: AuditAiRunState) =>
  ({ ai: { run: { state } } }) as unknown as AppAuditResult;

const unchecked = [
  { active: true, latestDepth: null },
] as Partial<TrackedKeywordItem>[] as TrackedKeywordItem[];

function setUp() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: Infinity } },
  });
  const keywords = vi.fn(async (): Promise<unknown> => "new keywords");
  const summary = vi.fn(async (): Promise<unknown> => "new summary");
  const actions = vi.fn(async () => actionsOf("day 1"));
  const audit = vi.fn(async () => auditOf("completed"));
  const actionsFigure = { queryKey: ACTIONS, read: actions };
  const auditFigure = { queryKey: AUDIT, read: audit };
  const options = reportProgressOptions(
    "app-1",
    [
      { queryKey: KEYWORDS, read: keywords },
      { queryKey: SUMMARY, read: summary },
      actionsFigure,
      auditFigure,
    ],
    { actions: actionsFigure, audit: auditFigure },
  );
  client.setQueryData(KEYWORDS, "old keywords");
  client.setQueryData(SUMMARY, "old summary");
  client.setQueryData(ACTIONS, actionsOf("day 1"));
  client.setQueryData(AUDIT, auditOf("completed"));
  return {
    client,
    keywords,
    summary,
    actions,
    audit,
    options,
    poll: () => client.fetchQuery({ ...options, staleTime: 0 }),
    shown: () => [client.getQueryData(KEYWORDS), client.getQueryData(SUMMARY)],
  };
}

const OLD = ["old keywords", "old summary"];
const NEW = ["new keywords", "new summary"];

const answerRun = (status: FirstRunStatus) =>
  vi.mocked(getFirstRun).mockResolvedValue(status);

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(getFirstRun).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("firstRunMoved", () => {
  it("moves when a stage gets another count or another total", () => {
    expect(firstRunMoved(run(3), run(4))).toBe(true);
    expect(
      firstRunMoved(run(3), {
        ...run(3),
        stages: [stage("rankings", 3, 3), ...run(3).stages.slice(1)],
      }),
    ).toBe(true);
  });

  it("does not move for a later expected time", () => {
    const later = run(3).stages.map((row) => ({
      ...row,
      expectedBy: "2026-12-30T03:00:00.000Z",
    }));

    expect(firstRunMoved(run(3), { ...run(3), stages: later })).toBe(false);
  });
});

describe("progressPollInterval", () => {
  const interval = (
    firstRun: FirstRunStatus,
    quietPolls: number,
    counts: { dataUpdateCount?: number; errorUpdateCount?: number } = {},
    keywords?: TrackedKeywordItem[],
    awaited = false,
  ) =>
    progressPollInterval(
      {
        data: { firstRun, quietPolls, failures: 0 },
        status: "success",
        dataUpdateCount: 1,
        errorUpdateCount: 0,
        ...counts,
      },
      keywords,
      awaited,
    );

  it("polls every 15 seconds, then once a minute in a long queue", () => {
    expect(interval(run(3), 0)).toBe(FIRST_RUN_POLL_MS);
    expect(interval(run(3), FAST_POLLS - 1)).toBe(FIRST_RUN_POLL_MS);
    expect(interval(run(3), FAST_POLLS)).toBe(LONG_QUEUE_POLL_MS);
    expect(interval(run(3), 0, { errorUpdateCount: FAST_POLLS })).toBe(
      LONG_QUEUE_POLL_MS,
    );
  });

  it("keeps looking for a while after the run moved, then stops", () => {
    expect(interval(run(TOTAL), 0)).toBe(FIRST_RUN_POLL_MS);
    expect(interval(run(TOTAL), FAST_POLLS)).toBe(false);
  });

  it("follows a keyword added to a finished app for ten minutes", () => {
    expect(interval(run(TOTAL), FAST_POLLS, {}, unchecked)).toBe(
      FIRST_RUN_POLL_MS,
    );
    expect(
      interval(
        run(TOTAL),
        FAST_POLLS,
        { dataUpdateCount: FAST_POLLS },
        unchecked,
      ),
    ).toBe(false);
  });

  it("keeps looking in a finished app while a figure or an audit is awaited", () => {
    const awaited = (errorUpdateCount: number) =>
      interval(run(TOTAL), FAST_POLLS, { errorUpdateCount }, [], true);

    expect(awaited(0)).toBe(FIRST_RUN_POLL_MS);
    expect(awaited(FAST_POLLS)).toBe(false);
  });

  it("waits for the first answer, and asks again when it failed", () => {
    const unanswered = (
      status: "pending" | "error",
      errorUpdateCount: number,
    ) =>
      progressPollInterval(
        { data: undefined, status, dataUpdateCount: 0, errorUpdateCount },
        unchecked,
        true,
      );

    expect(unanswered("pending", 0)).toBe(false);
    expect(unanswered("error", 1)).toBe(FIRST_RUN_POLL_MS);
    expect(unanswered("error", FAST_POLLS)).toBe(false);
  });
});

describe("awaitsFigures", () => {
  const awaits = ({ client }: ReturnType<typeof setUp>) =>
    awaitsFigures(client, {
      audit: { queryKey: AUDIT },
      ...{ summary: { queryKey: SUMMARY } },
    });

  it("waits for a shown figure that a change marked out of date", async () => {
    const report = setUp();
    expect(awaits(report)).toBe(false);

    await report.client.invalidateQueries({ queryKey: SUMMARY });
    expect(awaits(report)).toBe(true);

    await report.client.resetQueries({ queryKey: SUMMARY });
    expect(awaits(report)).toBe(false);
  });

  it("waits while an audit is queued or running", () => {
    const report = setUp();
    for (const state of ["queued", "running"] as const) {
      report.client.setQueryData(AUDIT, auditOf(state));
      expect(awaits(report)).toBe(true);
    }
  });
});

describe("reportProgressOptions", () => {
  it("leaves the figures alone on the first read and while nothing moves", async () => {
    const report = setUp();
    answerRun(run(3));

    expect((await report.poll()).quietPolls).toBe(0);
    expect((await report.poll()).quietPolls).toBe(1);

    expect(report.keywords).not.toHaveBeenCalled();
    expect(report.shown()).toEqual(OLD);
  });

  it("starts quiet only for an app that finished its first run", async () => {
    const collected = setUp();
    answerRun(run(TOTAL));
    expect((await collected.poll()).quietPolls).toBe(0);

    const finished = setUp();
    answerRun({ ...run(TOTAL), complete: true });
    expect((await finished.poll()).quietPolls).toBe(FAST_POLLS);
  });

  it("writes every figure at once, before the status that hides a note", async () => {
    const report = setUp();
    answerRun(run(3));
    await report.poll();
    const late = Promise.withResolvers<unknown>();
    report.summary.mockReturnValue(late.promise);
    answerRun(run(TOTAL));

    const poll = report.poll();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(report.keywords).toHaveBeenCalled();
    expect(report.shown()).toEqual(OLD);
    expect(
      report.client.getQueryData(report.options.queryKey)?.firstRun,
    ).toEqual(run(3));

    late.resolve("new summary");
    expect((await poll).firstRun).toEqual(run(TOTAL));
    expect(report.shown()).toEqual(NEW);
  });

  it("writes nothing when one figure fails, and tries again the next time", async () => {
    const report = setUp();
    answerRun(run(3));
    await report.poll();
    answerRun(run(TOTAL));
    report.summary.mockRejectedValueOnce(new Error("down"));

    await expect(report.poll()).rejects.toThrow("down");
    expect(report.shown()).toEqual(OLD);
    expect(
      report.client.getQueryData(report.options.queryKey)?.firstRun,
    ).toEqual(run(3));

    await report.poll();
    expect(report.shown()).toEqual(NEW);
  });

  describe("while the server puts a figure off", () => {
    const missedTurn = () =>
      new ApiError({
        statusCode: 503,
        error: "Service Unavailable",
        message: "The server is busy with other requests.",
        path: "/apps/app-1/summary",
        timestamp: "2026-12-31T12:00:00.000Z",
        retryAfterSeconds: 5,
        notStarted: true,
      });

    function openReport(summary: () => Promise<unknown>) {
      const { client } = setUp();
      client.setDefaultOptions({
        queries: { retry: shouldRetry, retryDelay: retryDelayFor },
      });
      const keywords = vi.fn(async () => "new keywords");
      const actions = figureOf({
        queryKey: ACTIONS,
        queryFn: async () => actionsOf("day 1"),
      });
      const audit = figureOf({
        queryKey: AUDIT,
        queryFn: async () => auditOf("completed"),
      });
      const options = reportProgressOptions(
        "app-1",
        [
          figureOf({ queryKey: KEYWORDS, queryFn: keywords }),
          figureOf({ queryKey: SUMMARY, queryFn: summary }),
          actions,
          audit,
        ],
        { actions, audit },
      );
      const poll = () => client.fetchQuery({ ...options, staleTime: 0 });
      return { client, keywords, poll };
    }

    it("asks again for that figure alone", async () => {
      const summary = vi
        .fn<() => Promise<unknown>>()
        .mockRejectedValueOnce(missedTurn())
        .mockRejectedValueOnce(missedTurn())
        .mockResolvedValue("new summary");
      const { client, keywords, poll } = openReport(summary);
      answerRun(run(3));
      await poll();
      answerRun(run(4));

      const read = poll();
      await vi.advanceTimersByTimeAsync(10_000);
      await read;

      expect(client.getQueryData(SUMMARY)).toBe("new summary");
      expect(summary).toHaveBeenCalledTimes(3);
      expect(keywords).toHaveBeenCalledTimes(1);
    });

    it("never reads the other figures more than twice for it", async () => {
      const { keywords, poll } = openReport(() => Promise.reject(missedTurn()));
      answerRun(run(3));
      await poll();
      answerRun(run(4));

      const read = expect(poll()).rejects.toBeInstanceOf(ApiError);
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      await read;

      expect(keywords.mock.calls.length).toBeLessThanOrEqual(2);
    });
  });

  it("writes nothing when the run moves on between the reads", async () => {
    const report = setUp();
    answerRun(run(3));
    await report.poll();
    vi.mocked(getFirstRun)
      .mockResolvedValueOnce(run(5))
      .mockResolvedValueOnce(run(6));

    expect(await report.poll()).toMatchObject({
      firstRun: run(3),
      quietPolls: 0,
    });
    expect(report.shown()).toEqual(OLD);
  });

  it("writes nothing once a newer read has replaced it", async () => {
    const report = setUp();
    answerRun(run(3));
    const observer = new QueryObserver(report.client, report.options);
    const stop = observer.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    const slow = Promise.withResolvers<unknown>();
    report.summary.mockReturnValueOnce(slow.promise);
    answerRun(run(TOTAL));
    void report.client.invalidateQueries({ queryKey: report.options.queryKey });
    await vi.advanceTimersByTimeAsync(0);
    await report.client.invalidateQueries({
      queryKey: report.options.queryKey,
    });
    expect(report.shown()).toEqual(NEW);

    slow.resolve("older summary");
    await vi.advanceTimersByTimeAsync(0);

    expect(report.shown()).toEqual(NEW);
    stop();
  });

  it("reads again only after the reads of a report that was closed", async () => {
    const { client } = setUp();
    const answers = [
      Promise.withResolvers<string>(),
      Promise.withResolvers<string>(),
    ];
    const summary = vi.fn(() => answers[summary.mock.calls.length - 1].promise);
    const options = reportProgressOptions(
      "app-1",
      [figureOf({ queryKey: SUMMARY, queryFn: summary })],
      {
        actions: { queryKey: ["none"], read: async () => actionsOf("day 1") },
        audit: { queryKey: ["none"], read: async () => auditOf("completed") },
      },
    );
    const poll = () => client.fetchQuery({ ...options, staleTime: 0 });
    answerRun(run(3));
    await poll();
    answerRun(run(TOTAL));

    const closed = poll().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    await client.cancelQueries({ queryKey: options.queryKey });
    await closed;
    const reopened = poll();
    await vi.advanceTimersByTimeAsync(0);
    expect(summary).toHaveBeenCalledOnce();

    answers[0].resolve("read before the report was opened again");
    await vi.advanceTimersByTimeAsync(0);
    expect(summary).toHaveBeenCalledTimes(2);
    expect(client.getQueryData(SUMMARY)).toBe("old summary");

    answers[1].resolve("new summary");
    await reopened;
    expect(client.getQueryData(SUMMARY)).toBe("new summary");
  });

  it("recovers when the browser goes offline before the figures are read", async () => {
    const { client } = setUp();
    const options = reportProgressOptions(
      "app-1",
      [figureOf({ queryKey: SUMMARY, queryFn: fetchSummary })],
      {
        actions: { queryKey: ["none"], read: async () => actionsOf("day 1") },
        audit: { queryKey: ["none"], read: async () => auditOf("completed") },
      },
    );
    async function fetchSummary() {
      if (!onlineManager.isOnline()) throw new TypeError("Failed to fetch");
      return "new summary";
    }
    const settled = vi.fn();
    const poll = () =>
      client
        .fetchQuery({ ...options, staleTime: 0, retry: false })
        .then(settled, settled);
    answerRun(run(3));
    await poll();
    settled.mockClear();
    vi.mocked(getFirstRun).mockImplementationOnce(async () => {
      onlineManager.setOnline(false);
      return run(TOTAL);
    });
    answerRun(run(TOTAL));

    void poll();
    await vi.advanceTimersByTimeAsync(0);
    onlineManager.setOnline(true);
    expect(settled).toHaveBeenCalledWith(new TypeError("Failed to fetch"));
    expect(client.getQueryData(SUMMARY)).toBe("old summary");

    void poll();
    await vi.advanceTimersByTimeAsync(0);
    expect(client.getQueryData(SUMMARY)).toBe("new summary");
  });

  it("never takes the action list a closed report was still reading", async () => {
    const { client } = setUp();
    const closedAnswer = Promise.withResolvers<ActionListResult>();
    const actions = figureOf({
      queryKey: ACTIONS,
      queryFn: vi
        .fn(async () => actionsOf("day 2"))
        .mockReturnValueOnce(closedAnswer.promise),
    });
    const options = reportProgressOptions("app-1", [actions], {
      actions,
      audit: { queryKey: ["none"], read: async () => auditOf("completed") },
    });
    const poll = () => client.fetchQuery({ ...options, staleTime: 0 });
    answerRun(run(3));
    await poll();

    const closed = poll().catch(() => undefined);
    await vi.advanceTimersByTimeAsync(0);
    await client.cancelQueries({ queryKey: options.queryKey });
    await closed;
    const reopened = poll();
    await vi.advanceTimersByTimeAsync(0);
    closedAnswer.resolve(actionsOf("day 1"));
    await reopened;

    expect(client.getQueryData(ACTIONS)).toEqual(actionsOf("day 2"));
  });

  it.each([
    {
      change: "a queued audit",
      apply: (client: QueryClient) =>
        client.setQueryData(AUDIT, auditOf("queued")),
    },
    {
      change: "an invalidation",
      apply: (client: QueryClient) =>
        client.invalidateQueries({ queryKey: SUMMARY }),
    },
  ])(
    "keeps $change that arrives while the figures are read",
    async ({ apply }) => {
      const report = setUp();
      answerRun(run(3));
      await report.poll();
      const held = Promise.withResolvers<string>();
      report.summary.mockReturnValueOnce(held.promise);
      answerRun(run(TOTAL));

      const batch = report.poll();
      await vi.advanceTimersByTimeAsync(0);
      await apply(report.client);
      held.resolve("summary from before the change");

      expect(await batch).toMatchObject({ firstRun: run(3), quietPolls: 0 });
      expect(report.shown()).toEqual(OLD);
      expect(
        awaitsFigures(report.client, {
          audit: { queryKey: AUDIT },
          ...{ summary: { queryKey: SUMMARY } },
        }),
      ).toBe(true);
      await report.poll();
      expect(report.shown()).toEqual(NEW);
    },
  );

  it("leaves out a section that never loaded", async () => {
    const report = setUp();
    await report.client.resetQueries({ queryKey: SUMMARY });
    answerRun(run(3));
    await report.poll();
    answerRun(run(TOTAL));

    await report.poll();

    expect(report.summary).not.toHaveBeenCalled();
    expect(report.shown()).toEqual(["new keywords", undefined]);
  });

  it("reads a section again that was still loading when the run moved", async () => {
    const report = setUp();
    await report.client.resetQueries({ queryKey: SUMMARY });
    const first = Promise.withResolvers<string>();
    void report.client.prefetchQuery({
      queryKey: SUMMARY,
      queryFn: () => first.promise,
    });
    answerRun(run(3));
    await report.poll();
    answerRun(run(TOTAL));

    const poll = report.poll();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(report.shown()).toEqual(["old keywords", undefined]);

    first.resolve("old summary");
    await poll;
    expect(report.shown()).toEqual(NEW);
  });

  it("reads the figures again when the actions were generated later", async () => {
    const report = setUp();
    answerRun(run(TOTAL));
    await report.poll();
    expect((await report.poll()).quietPolls).toBe(1);
    report.actions.mockResolvedValue(actionsOf("day 2"));

    expect((await report.poll()).quietPolls).toBe(0);

    expect(report.client.getQueryData(ACTIONS)).toEqual(actionsOf("day 2"));
    expect(report.shown()).toEqual(NEW);
  });

  it("reads the figures again only once a running audit has finished", async () => {
    const report = setUp();
    report.client.setQueryData(AUDIT, auditOf("running"));
    report.audit.mockResolvedValue(auditOf("running"));
    answerRun(run(TOTAL));
    await report.poll();
    await report.poll();
    expect(report.shown()).toEqual(OLD);

    report.audit.mockResolvedValue(auditOf("completed"));
    await report.poll();
    expect(report.shown()).toEqual(NEW);
    expect(report.client.getQueryData(AUDIT)).toEqual(auditOf("completed"));
  });

  it("starts the fast polls again when the run moves after many failures", async () => {
    const report = setUp();
    answerRun(run(3));
    await report.poll();
    vi.mocked(getFirstRun).mockRejectedValue(new Error("down"));
    for (let failure = 0; failure < FAST_POLLS; failure += 1) {
      await report.poll().catch(() => undefined);
    }
    const interval = () => {
      const state = report.client.getQueryState(report.options.queryKey);
      assert(state);
      return progressPollInterval(state, [], false);
    };
    expect(interval()).toBe(LONG_QUEUE_POLL_MS);

    answerRun(run(TOTAL));
    await report.poll();
    expect(interval()).toBe(FIRST_RUN_POLL_MS);
  });

  it("reads the figures again after an invalidation", async () => {
    const report = setUp();
    answerRun(run(TOTAL));
    await report.poll();
    await report.client.invalidateQueries({ queryKey: KEYWORDS });

    await report.poll();

    expect(report.shown()).toEqual(NEW);
  });

  it("reads figures older than five minutes again", async () => {
    const report = setUp();
    answerRun(run(TOTAL));
    await report.poll();
    vi.advanceTimersByTime(FIGURES_MAX_AGE_MS);
    await report.poll();
    expect(report.shown()).toEqual(OLD);

    vi.advanceTimersByTime(1);
    await report.poll();
    expect(report.shown()).toEqual(NEW);
  });

  describe("in the browser", () => {
    beforeEach(() => environmentManager.setIsServer(() => false));
    afterEach(() => environmentManager.setIsServer(() => isServer));

    it("tries again when a figure fails before the first status is known", async () => {
      const report = setUp();
      report.summary.mockRejectedValueOnce(new Error("down"));
      answerRun(run(TOTAL));
      const stop = new QueryObserver(report.client, {
        ...report.options,
        refetchInterval: ({ state }) => progressPollInterval(state, [], false),
      }).subscribe(() => {});
      await vi.advanceTimersByTimeAsync(0);
      expect(report.shown()).toEqual(OLD);

      await vi.advanceTimersByTimeAsync(FIRST_RUN_POLL_MS);

      expect(report.shown()).toEqual(NEW);
      stop();
    });

    it("reads the figures again when the server could not read the status", async () => {
      const report = setUp();
      answerRun(run(TOTAL));

      expect((await report.poll()).firstRun).toEqual(run(TOTAL));

      expect(report.shown()).toEqual(NEW);
    });

    async function refreshed(failures: number) {
      const report = setUp();
      vi.mocked(getFirstRun).mockResolvedValue({
        ...run(TOTAL),
        complete: true,
      });
      const observer = new QueryObserver(report.client, {
        ...report.options,
        refetchInterval: ({ state }) => progressPollInterval(state, [], false),
      });
      const stop = observer.subscribe(() => {});
      await vi.advanceTimersByTimeAsync(0);
      vi.mocked(getFirstRun).mockClear();
      report.client.setQueryData(KEYWORDS, OLD[0]);
      report.client.setQueryData(SUMMARY, OLD[1]);
      report.summary.mockClear();
      for (let failure = 0; failure < failures; failure += 1) {
        report.summary.mockRejectedValueOnce(new Error("down"));
      }
      await report.client.invalidateQueries();
      return { ...report, stop };
    }

    it("reads a refreshed app again when one figure failed, then stops", async () => {
      const report = await refreshed(1);
      expect(report.shown()).toEqual(OLD);

      await vi.advanceTimersByTimeAsync(FIRST_RUN_POLL_MS);
      expect(report.shown()).toEqual(NEW);

      await vi.advanceTimersByTimeAsync(FAST_POLLS * FIRST_RUN_POLL_MS);
      expect(report.summary).toHaveBeenCalledTimes(2);
      report.stop();
    });

    it("gives up on a figure that always fails", async () => {
      const report = await refreshed(2 * FAST_POLLS);

      await vi.advanceTimersByTimeAsync(3 * FAST_POLLS * FIRST_RUN_POLL_MS);

      expect(report.shown()).toEqual(OLD);
      expect(report.summary).toHaveBeenCalledTimes(FAST_POLLS);
      expect(getFirstRun).toHaveBeenCalledTimes(FAST_POLLS);
      report.stop();
    });
  });
});
