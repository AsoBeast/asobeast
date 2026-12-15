import { describe, expect, it } from "vitest";
import { changedFieldsLabel } from "./change-labels";

describe("changedFieldsLabel", () => {
  it("W-PH-14 names the changed fields in order", () => {
    expect(changedFieldsLabel(["title", "screenshotCaptions"])).toBe(
      "Title and Screenshot captions",
    );
  });

  it("names the fields in listing order whatever order they came in", () => {
    expect(changedFieldsLabel(["description", "subtitle"])).toBe(
      "Subtitle and Description",
    );
    expect(changedFieldsLabel(["icon", "title", "description"])).toBe(
      "Title, Description, and Icon",
    );
  });

  it("names a repeated field once", () => {
    expect(changedFieldsLabel(["title", "title"])).toBe("Title");
  });
});
