import { afterEach, describe, expect, it, vi } from "vitest";
import {
  getWorkspaceReviews,
  postReviewReply,
  withdrawReviewReply,
} from "./reviews";

function stubFetch(): { url: string; method: string | undefined }[] {
  const sent: { url: string; method: string | undefined }[] = [];
  vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push({ url: String(input), method: init?.method });
    return Promise.resolve(
      new Response(JSON.stringify({ review: {} }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
  });
  return sent;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("review reply posting calls", () => {
  it("posts and withdraws the kept reply of a review", async () => {
    const sent = stubFetch();

    await postReviewReply("app-1", "rev/1");
    await withdrawReviewReply("app-1", "rev/1");

    expect(sent).toEqual([
      {
        url: expect.stringMatching(
          /\/apps\/app-1\/reviews\/rev%2F1\/reply\/post$/,
        ),
        method: "POST",
      },
      {
        url: expect.stringMatching(
          /\/apps\/app-1\/reviews\/rev%2F1\/reply\/post$/,
        ),
        method: "DELETE",
      },
    ]);
  });
});

describe("getWorkspaceReviews", () => {
  const queryOf = (url: string) =>
    Object.fromEntries(new URL(url, "http://localhost").searchParams);

  it("asks for every app with no query when nothing is filtered", async () => {
    const sent = stubFetch();

    await getWorkspaceReviews();
    await getWorkspaceReviews({ appId: [], replyState: [] });

    expect(sent).toHaveLength(2);
    for (const { url } of sent) {
      expect(url).toMatch(/\/reviews$/);
    }
  });

  it("sends every filter it is given and joins the lists", async () => {
    const sent = stubFetch();

    await getWorkspaceReviews({
      appId: ["app-1", "app-2"],
      store: "APP_STORE",
      folderId: "folder-1",
      score: 1,
      from: "2026-09-19",
      replyState: ["needs_reply", "updated"],
      sort: "lowest",
      cursor: "c50",
      limit: 50,
    });

    expect(queryOf(sent[0].url)).toEqual({
      appId: "app-1,app-2",
      store: "APP_STORE",
      folderId: "folder-1",
      score: "1",
      from: "2026-09-19",
      replyState: "needs_reply,updated",
      sort: "lowest",
      cursor: "c50",
      limit: "50",
    });
  });
});
