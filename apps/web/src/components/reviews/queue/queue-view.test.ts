import { describe, expect, it } from "vitest";
import {
  REVIEW_LIST_APPS_MAX,
  type ReviewItem,
  type ReviewReplyItem,
  type WorkspaceReviewItem,
} from "@asobeast/shared";
import {
  appsInView,
  departedReviews,
  emptyQueue,
  inQueue,
  leavingReviews,
  moreInQueue,
  nextInQueue,
  nextShown,
  periodWords,
  queueCounts,
  queueFilters,
  queueStatsFilters,
  queueView,
  shownReviews,
  type ReviewQueueView,
} from "./queue-view";

const ISO = "2026-12-01T00:00:00.000Z";
const REPLY: ReviewReplyItem = {
  text: "Thanks",
  tone: null,
  model: null,
  generatedAt: null,
  updatedAt: ISO,
  repliedAt: null,
};
const VIEW: ReviewQueueView = {
  queue: "waiting",
  app: [],
  store: null,
  folder: null,
  score: null,
  since: "90d",
  sort: "lowest",
};
const NONE = { needsReply: 0, drafted: 0, replied: 0, updated: 0 };

const row = (
  id: string,
  over: Partial<ReviewItem> = {},
): WorkspaceReviewItem => ({
  id,
  reviewId: `store-${id}`,
  userName: null,
  score: 1,
  title: null,
  text: "Broken",
  version: null,
  reviewedAt: ISO,
  repliedAt: null,
  replyText: null,
  reply: null,
  app: {
    id: "app-1",
    name: "Nimbus",
    iconUrl: null,
    store: "APP_STORE",
    storeAppId: "1",
    country: "us",
  },
  ...over,
});

const waiting = row("waiting");
const drafted = row("drafted", { reply: REPLY });
const replied = row("replied", { reply: { ...REPLY, repliedAt: ISO } });
const updated = row("updated", {
  repliedAt: "2026-11-01T00:00:00.000Z",
  replyText: "Fixed",
});
const ROWS = [waiting, drafted, replied, updated];
const idsOf = (rows: WorkspaceReviewItem[]) => rows.map(({ id }) => id);

describe("queueView", () => {
  it("drops empty apps and keeps no more than one request takes", () => {
    const app = Array.from(
      { length: REVIEW_LIST_APPS_MAX + 1 },
      (_, index) => `app-${index}`,
    );

    expect(queueView({ ...VIEW, app: ["", "app-1"], reply: "r" })).toEqual({
      ...VIEW,
      app: ["app-1"],
    });
    expect(queueView({ ...VIEW, app, reply: null }).app).toEqual(
      app.slice(0, REVIEW_LIST_APPS_MAX),
    );
  });
});

describe("queueFilters", () => {
  it.each([
    ["waiting", ["needs_reply", "updated"]],
    ["drafts", ["drafted"]],
    ["replied", ["replied"]],
    ["all", undefined],
  ] as const)("asks for the states of %s", (queue, replyState) => {
    expect(queueFilters({ ...VIEW, queue })).toEqual({
      ...(replyState ? { replyState } : {}),
      since: "90d",
      sort: "lowest",
    });
  });

  it("sends every filter that is set and one order of apps", () => {
    expect(
      queueFilters({
        ...VIEW,
        app: ["app-2", "app-1"],
        store: "GOOGLE_PLAY",
        folder: "folder-1",
        score: 2,
        sort: "newest",
      }),
    ).toEqual({
      appId: ["app-1", "app-2"],
      store: "GOOGLE_PLAY",
      folderId: "folder-1",
      score: 2,
      replyState: ["needs_reply", "updated"],
      since: "90d",
      sort: "newest",
    });
  });

  it("leaves the period out for any time", () => {
    expect(queueFilters({ ...VIEW, since: "any" })).not.toHaveProperty("since");
  });
});

describe("queueStatsFilters", () => {
  it("keeps the apps, the store, the folder and the period alone", () => {
    expect(
      queueStatsFilters({
        ...VIEW,
        queue: "drafts",
        app: ["app-2", "app-1"],
        store: "GOOGLE_PLAY",
        folder: "folder-1",
        score: 2,
        sort: "newest",
      }),
    ).toEqual({
      appId: ["app-1", "app-2"],
      store: "GOOGLE_PLAY",
      folderId: "folder-1",
      since: "90d",
    });
  });

  it("leaves the period out for any time", () => {
    expect(queueStatsFilters({ ...VIEW, since: "any" })).toEqual({});
  });
});

describe("appsInView", () => {
  const APPS = [
    { id: "app-1", store: "APP_STORE", folderId: "folder-1" },
    { id: "app-2", store: "GOOGLE_PLAY", folderId: null },
    { id: "app-3", store: "APP_STORE", folderId: null },
  ] as const;

  it.each([
    ["every app without a filter", {}, ["app-1", "app-2", "app-3"]],
    ["the chosen apps", { app: ["app-2", "gone"] }, ["app-2"]],
    ["the apps of a store", { store: "APP_STORE" }, ["app-1", "app-3"]],
    ["the apps of a folder", { folder: "folder-1" }, ["app-1"]],
    [
      "the apps every filter keeps",
      { app: ["app-1", "app-2"], store: "GOOGLE_PLAY" },
      ["app-2"],
    ],
  ] as const)("names %s", (_, over, ids) => {
    const view = { ...VIEW, ...over } as ReviewQueueView;
    expect(appsInView(APPS, view).map(({ id }) => id)).toEqual(ids);
  });
});

describe("queueCounts", () => {
  it("adds updated reviews to the waiting ones and every state to all", () => {
    expect(
      queueCounts({ needsReply: 4, drafted: 3, replied: 2, updated: 1 }),
    ).toEqual({ waiting: 5, drafts: 3, replied: 2, all: 10 });
  });
});

describe("inQueue", () => {
  it.each([
    ["waiting", ["waiting", "updated"]],
    ["drafts", ["drafted"]],
    ["replied", ["replied"]],
    ["all", ["waiting", "drafted", "replied", "updated"]],
  ] as const)("keeps the rows of %s", (queue, ids) => {
    expect(idsOf(ROWS.filter((each) => inQueue(each, queue)))).toEqual(ids);
  });
});

describe("rows that leave", () => {
  it("names the loaded rows that are no longer in the queue", () => {
    expect(leavingReviews(ROWS, "waiting")).toEqual(["drafted", "replied"]);
    expect(leavingReviews(ROWS, "all")).toEqual([]);
  });

  it("keeps an answered row until it is marked as gone", () => {
    expect(idsOf(shownReviews(ROWS, "waiting", new Set()))).toEqual(
      idsOf(ROWS),
    );
    expect(idsOf(shownReviews(ROWS, "waiting", new Set(["drafted"])))).toEqual([
      "waiting",
      "replied",
      "updated",
    ]);
  });

  it("shows a row again once it is back in the queue", () => {
    expect(
      idsOf(shownReviews([waiting], "waiting", new Set(["waiting"]))),
    ).toEqual(["waiting"]);
  });

  it("marks every answered row as gone once no reply is open", () => {
    expect([...departedReviews(new Set(), ROWS, "waiting", false)]).toEqual([
      "drafted",
      "replied",
    ]);
  });

  it("marks nothing new while a reply is open and forgets a returned row", () => {
    expect([
      ...departedReviews(
        new Set(["drafted", "waiting"]),
        ROWS,
        "waiting",
        true,
      ),
    ]).toEqual(["drafted"]);
  });

  it("answers the same set when nothing changed", () => {
    const left = new Set(["drafted", "replied"]);

    expect(departedReviews(left, ROWS, "waiting", false)).toBe(left);
    expect(departedReviews(left, ROWS, "waiting", true)).toBe(left);
  });
});

describe("moreInQueue", () => {
  it("asks for the next page of a filtered queue whatever the counts say", () => {
    expect(
      moreInQueue(ROWS, { ...NONE, needsReply: 1, updated: 1 }, "waiting"),
    ).toBe(true);
    expect(moreInQueue(ROWS, NONE, "drafts")).toBe(true);
  });

  it("looks for waiting reviews only when every review is listed", () => {
    const counts = { needsReply: 1, drafted: 9, replied: 9, updated: 1 };

    expect(moreInQueue(ROWS, counts, "all")).toBe(false);
    expect(moreInQueue(ROWS, { ...counts, needsReply: 2 }, "all")).toBe(true);
  });
});

describe("nextShown", () => {
  it("names the first shown row after the one that left", () => {
    expect(nextShown(ROWS, [waiting, updated], "drafted")).toBe("updated");
  });

  it("names none when the last row left", () => {
    expect(nextShown(ROWS, [waiting], "updated")).toBeUndefined();
  });

  it("names the first shown row when the row is no longer loaded", () => {
    expect(nextShown(ROWS, [replied], "gone")).toBe("replied");
  });
});

describe("nextInQueue", () => {
  it("skips the rows that were answered meanwhile", () => {
    expect(nextInQueue(ROWS, "waiting", "waiting")).toBe("updated");
  });

  it("stays in the queue that is open", () => {
    const second = row("second", { reply: REPLY });

    expect(nextInQueue([...ROWS, second], "drafted", "drafts")).toBe("second");
  });

  it("goes to a review that still waits when every review is listed", () => {
    expect(nextInQueue(ROWS, "waiting", "all")).toBe("updated");
  });

  it("names none at the end and never goes back to the top", () => {
    expect(nextInQueue(ROWS, "updated", "waiting")).toBeNull();
    expect(nextInQueue([waiting, drafted], "drafted", "waiting")).toBeNull();
  });

  it("names none for a review that is not loaded", () => {
    expect(nextInQueue(ROWS, "gone", "waiting")).toBeNull();
  });
});

describe("periodWords", () => {
  it("names the chosen days or any time", () => {
    expect(periodWords("30d")).toBe("Last 30 days");
    expect(periodWords("any")).toBe("Any time");
  });
});

describe("emptyQueue", () => {
  const input = { apps: 2, view: VIEW, counts: NONE, anyStored: true };

  it("asks for an app when none is tracked", () => {
    expect(emptyQueue({ ...input, apps: 0 })).toBe("no-apps");
  });

  it.each([
    { app: ["app-1"] },
    { store: "APP_STORE" as const },
    { folder: "folder-1" },
    { score: 5 },
  ])("blames a filter that is set: %o", (filter) => {
    expect(emptyQueue({ ...input, view: { ...VIEW, ...filter } })).toBe(
      "no-match",
    );
  });

  it("says a star filter with nothing waiting is no match, not all answered", () => {
    expect(
      emptyQueue({
        ...input,
        view: { ...VIEW, score: 5 },
        counts: { ...NONE, replied: 3 },
      }),
    ).toBe("no-match");
  });

  it("says everything is answered when the other states hold reviews", () => {
    expect(emptyQueue({ ...input, counts: { ...NONE, replied: 3 } })).toBe(
      "all-answered",
    );
  });

  it.each([
    ["drafts", "no-drafts"],
    ["replied", "none-replied"],
  ] as const)(
    "says %s holds nothing when only other states hold reviews",
    (queue, reason) => {
      const view = { ...VIEW, queue };
      const counts = { ...NONE, needsReply: 3 };

      expect(emptyQueue({ ...input, view, counts })).toBe(reason);
      expect(
        emptyQueue({ ...input, view: { ...view, score: 5 }, counts }),
      ).toBe("no-match");
    },
  );

  it("says nothing is recent when older reviews are stored", () => {
    expect(emptyQueue(input)).toBe("nothing-recent");
  });

  it("says no review is stored when there is none at all", () => {
    expect(emptyQueue({ ...input, anyStored: false })).toBe("no-reviews");
    expect(emptyQueue({ ...input, view: { ...VIEW, since: "any" } })).toBe(
      "no-reviews",
    );
  });
});
