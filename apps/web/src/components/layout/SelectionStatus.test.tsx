import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SelectionStatus } from "./SelectionStatus";

describe("SelectionStatus", () => {
  it.each([
    [0, ""],
    [2, "2 selected"],
    [1200, "1,200 selected"],
  ])("says %i as %j", (count, words) => {
    expect(renderToStaticMarkup(<SelectionStatus count={count} />)).toBe(
      `<p role="status" class="sr-only">${words}</p>`,
    );
  });
});
