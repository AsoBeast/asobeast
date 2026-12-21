import { describe, expect, it } from "vitest";
import { unfilledNotice } from "./unfilled-variables";

describe("unfilledNotice", () => {
  it("says nothing when every variable is filled in", () => {
    expect(unfilledNotice([])).toBeNull();
  });

  it("names the one variable that is left", () => {
    expect(unfilledNotice(["author"])).toBe(
      "Replace {author} with your own words. Post, Copy and Mark as replied wait until then.",
    );
  });

  it("names two variables", () => {
    expect(unfilledNotice(["author", "version"])).toBe(
      "Replace {author} and {version} with your own words. Post, Copy and Mark as replied wait until then.",
    );
  });

  it("names all three variables", () => {
    expect(unfilledNotice(["author", "app", "version"])).toBe(
      "Replace {author}, {app}, and {version} with your own words. Post, Copy and Mark as replied wait until then.",
    );
  });
});
