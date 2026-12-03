import { describe, expect, it } from "vitest";
import { changedFieldsLabel } from "./change-labels";

describe("changedFieldsLabel", () => {
  it("W-PH-14 names the changed fields in order", () => {
    expect(changedFieldsLabel(["title", "screenshotCaptions"])).toBe(
      "Title, Screenshot captions",
    );
  });
});
