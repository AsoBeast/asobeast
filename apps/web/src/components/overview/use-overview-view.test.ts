import { describe, expect, it } from "vitest";
import { overviewTitle } from "./use-overview-view";

describe("overviewTitle", () => {
  it("names the peer chart only on the top 10 figure", () => {
    expect(overviewTitle("top10", "peers")).toBe("Top 10 share against peers");
    expect(overviewTitle("top10", "bands")).toBe(
      "Tracked keywords by rank band",
    );
    expect(overviewTitle("visibility", "peers")).toBe("Search visibility");
  });
});
