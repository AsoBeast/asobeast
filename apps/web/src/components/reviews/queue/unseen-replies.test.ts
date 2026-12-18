import { describe, expect, it } from "vitest";
import { unseenReplies } from "./unseen-replies";

const APPLE = { store: "APP_STORE" } as const;
const PLAY = { store: "GOOGLE_PLAY" } as const;

describe("unseenReplies", () => {
  it("warns when a review of an App Store app is listed", () => {
    expect(unseenReplies([PLAY, APPLE])).toBe(true);
  });

  it("says nothing for Google Play alone", () => {
    expect(unseenReplies([PLAY])).toBe(false);
  });

  it("says nothing when no review is listed", () => {
    expect(unseenReplies([])).toBe(false);
  });
});
