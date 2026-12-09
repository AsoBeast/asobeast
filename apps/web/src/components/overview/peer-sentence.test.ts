import { describe, expect, it } from "vitest";
import type { PeerComparison } from "@asobeast/shared";
import { formatPoints, peerSentence, placesMoved } from "./peer-sentence";

function comparison(
  fellLikeYou: number | null,
  pool: PeerComparison["pool"] = { share: 51, change: 0, peers: 8 },
  ownChange = -18.4,
): PeerComparison {
  return {
    country: "us",
    from: "2026-11-01",
    to: "2026-11-30",
    status: "ready",
    keywords: 130,
    live: 120,
    own: { share: 45.8, change: ownChange },
    pool,
    fellLikeYou,
    peers: [],
    days: [],
    searchChanges: [],
  };
}

describe("formatPoints", () => {
  it("signs a change with a true minus and one decimal", () => {
    expect(formatPoints(-18.4)).toBe("−18.4 points");
    expect(formatPoints(0.6)).toBe("+0.6 points");
    expect(formatPoints(0)).toBe("0.0 points");
  });

  it("drops the sign of a change that rounds to nothing", () => {
    expect(formatPoints(-0.04)).toBe("0.0 points");
  });
});

describe("peerSentence", () => {
  it("says only the own share is drawn without a peers' line", () => {
    expect(peerSentence(comparison(null, null))).toBe(
      "Fewer than 3 apps from other developers share your top 10s often enough to draw a peers' line, so only your own share is shown.",
    );
  });

  it("calls the fall the app's own when no peer fell like it", () => {
    expect(peerSentence(comparison(0))).toBe(
      "Your top 10 share moved −18.4 points over these days while your 8 peers moved 0.0 points. None of them fell like you, so the fall looks like your own.",
    );
  });

  it("counts the peers that fell when they are at most half", () => {
    expect(
      peerSentence(comparison(4, { share: 47, change: -4.2, peers: 8 })),
    ).toBe(
      "Your top 10 share moved −18.4 points over these days and your 8 peers moved −4.2 points. 4 of them fell at least half as far as you.",
    );
  });

  it("says the market moved when more than half the peers fell", () => {
    expect(
      peerSentence(comparison(5, { share: 33.1, change: -17.9, peers: 8 })),
    ).toBe(
      "Your top 10 share moved −18.4 points over these days and your 8 peers moved −17.9 points. 5 of them fell at least half as far, so the results of this market moved.",
    );
  });

  it("states both changes when the app did not fall", () => {
    expect(
      peerSentence(comparison(null, { share: 52, change: 1, peers: 8 }, 0.6)),
    ).toBe(
      "Your top 10 share moved +0.6 points over these days and your 8 peers moved +1.0 points.",
    );
  });
});

describe("placesMoved", () => {
  it("names only the places that moved", () => {
    expect(placesMoved(0, 22)).toBe("Lost 22 top 10 places");
    expect(placesMoved(1, 0)).toBe("Gained 1 top 10 place");
    expect(placesMoved(3, 1)).toBe("Lost 1 and gained 3 top 10 places");
    expect(placesMoved(0, 0)).toBeNull();
  });
});
