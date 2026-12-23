import { describe, expect, it } from "vitest";
import type { ReviewReplyItem } from "@asobeast/shared";
import {
  forgetUnsavedReply,
  keepUnsavedReply,
  pendingReplySave,
  trackReplySave,
  unsavedReply,
} from "./unsaved-replies";

const REPLY = { text: "One" } as ReviewReplyItem;

describe("unsaved replies", () => {
  it("forgets only the text that was saved", () => {
    keepUnsavedReply("rev-1", { text: "One more", base: "One" });

    forgetUnsavedReply("rev-1", "One");
    expect(unsavedReply("rev-1")).toEqual({ text: "One more", base: "One" });

    forgetUnsavedReply("rev-1", "One more");
    expect(unsavedReply("rev-1")).toBeNull();
  });

  it("knows the newest save of a review until it ends", async () => {
    const first = { text: "One", saved: Promise.resolve(REPLY) };
    const { promise, reject } = Promise.withResolvers<ReviewReplyItem>();
    const second = { text: "Two", saved: promise };

    trackReplySave("rev-1", first);
    trackReplySave("rev-1", second);
    await first.saved;
    expect(pendingReplySave("rev-1")).toBe(second);
    expect(pendingReplySave("rev-2")).toBeNull();

    reject(new Error("offline"));
    await second.saved.catch(() => null);
    await new Promise((resolve) => setTimeout(resolve));
    expect(pendingReplySave("rev-1")).toBeNull();
  });
});
