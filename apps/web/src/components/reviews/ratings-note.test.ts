import { describe, expect, it } from "vitest";
import { ratingsNote } from "./ratings-note";

describe("ratingsNote", () => {
  it.each([
    [4.6, 1200, "Average of 1,200 ratings"],
    [4, 1, "Average of 1 rating"],
    [null, null, "No ratings read yet"],
    [null, 0, "No ratings yet"],
    [null, 12, "No average read yet"],
  ])("reads an average of %s over %s ratings as %s", (average, count, note) => {
    expect(ratingsNote(average, count)).toBe(note);
  });
});
