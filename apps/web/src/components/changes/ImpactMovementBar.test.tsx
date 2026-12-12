import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ImpactMovementBar } from "./ImpactMovementBar";

describe("ImpactMovementBar", () => {
  it("names every moved segment as one list", () => {
    const markup = renderToStaticMarkup(
      <ImpactMovementBar
        movement={{
          measured: 9,
          improved: 4,
          entered: 2,
          unchanged: 0,
          exited: 1,
          declined: 2,
        }}
      />,
    );

    expect(markup).toContain(
      'aria-label="4 improved, 2 started ranking, 1 stopped ranking, and 2 declined"',
    );
  });
});
