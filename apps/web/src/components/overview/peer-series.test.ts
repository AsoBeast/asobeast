import { describe, expect, it } from "vitest";
import type { PeerComparison, PeerComparisonDay } from "@asobeast/shared";
import {
  peerAxis,
  peerRows,
  searchChangeStarts,
  type PeerRow,
} from "./peer-series";

function day(
  date: string,
  own: number,
  peers: number | null,
  lost = 0,
): PeerComparisonDay {
  return { date, live: 120, own, peers, gained: 0, lost };
}

function comparison(
  days: PeerComparisonDay[],
  searchChanges: string[] = [],
): PeerComparison {
  return {
    country: "us",
    from: "2026-11-01",
    to: "2026-11-03",
    status: "ready",
    keywords: 130,
    live: 120,
    own: { share: 45.8, change: -18.4 },
    pool: { share: 51, change: 0, peers: 8 },
    fellLikeYou: 0,
    peers: [],
    days,
    searchChanges,
  };
}

const rowAt = (own: number, peers?: number): PeerRow => ({
  date: "2026-11-01",
  own,
  ...(peers === undefined ? {} : { peers }),
  gained: 0,
  lost: 0,
  searchChanged: false,
});

describe("peerRows", () => {
  it("keeps the days in order with their values", () => {
    expect(
      peerRows(
        comparison([
          day("2026-11-01", 64.2, 51),
          day("2026-11-02", 45.8, 51.4, 22),
        ]),
      ),
    ).toEqual([
      {
        date: "2026-11-01",
        own: 64.2,
        peers: 51,
        gained: 0,
        lost: 0,
        searchChanged: false,
      },
      {
        date: "2026-11-02",
        own: 45.8,
        peers: 51.4,
        gained: 0,
        lost: 22,
        searchChanged: false,
      },
    ]);
  });

  it("leaves the peers out of a day without a peers' line", () => {
    const [row] = peerRows(comparison([day("2026-11-01", 64.2, null)]));

    expect(row).not.toHaveProperty("peers");
  });

  it("flags a day whose step may span a search change", () => {
    const rows = peerRows(
      comparison(
        [day("2026-11-01", 64.2, 51), day("2026-11-02", 64.2, 51)],
        ["2026-11-02"],
      ),
    );

    expect(rows.map((row) => row.searchChanged)).toEqual([false, true]);
  });
});

describe("searchChangeStarts", () => {
  it("marks only the first day of each run of search change days", () => {
    const rows = peerRows(
      comparison(
        [
          day("2026-11-01", 64.2, 51),
          day("2026-11-02", 64.2, 51),
          day("2026-11-03", 64.2, 51),
          day("2026-11-04", 64.2, 51),
          day("2026-11-05", 64.2, 51),
        ],
        ["2026-11-01", "2026-11-02", "2026-11-04", "2026-11-05"],
      ),
    );

    expect(searchChangeStarts(rows)).toEqual(["2026-11-01", "2026-11-04"]);
  });
});

describe("peerAxis", () => {
  it("pads both lines and rounds outward to whole tens", () => {
    expect(peerAxis([rowAt(64.2, 51), rowAt(45.8, 51.4)])).toEqual({
      domain: [40, 70],
      valueTicks: [40, 50, 60, 70],
    });
  });

  it("never reaches below zero", () => {
    expect(peerAxis([rowAt(0.4), rowAt(3)])).toEqual({
      domain: [0, 10],
      valueTicks: [0, 10],
    });
  });

  it("ticks every 20 across a span wider than 60 and stops at 100", () => {
    expect(peerAxis([rowAt(5, 98)])).toEqual({
      domain: [0, 100],
      valueTicks: [0, 20, 40, 60, 80, 100],
    });
  });

  it("keeps the ends on a tick when it ticks every 20", () => {
    expect(peerAxis([rowAt(16, 74)])).toEqual({
      domain: [0, 80],
      valueTicks: [0, 20, 40, 60, 80],
    });
  });

  it("keeps ticks of ten across a span of exactly 60", () => {
    expect(peerAxis([rowAt(25, 75)])).toEqual({
      domain: [20, 80],
      valueTicks: [20, 30, 40, 50, 60, 70, 80],
    });
  });

  it("reaches past 100 when a level the chain carries back does", () => {
    expect(peerAxis([rowAt(110, 50)])).toEqual({
      domain: [40, 120],
      valueTicks: [40, 60, 80, 100, 120],
    });
  });

  it("reaches below zero when a level the chain carries back does", () => {
    expect(peerAxis([rowAt(-12, 20)])).toEqual({
      domain: [-20, 30],
      valueTicks: [-20, -10, 0, 10, 20, 30],
    });
  });

  it("stays below zero when both lines do", () => {
    expect(peerAxis([rowAt(-30, -20)])).toEqual({
      domain: [-40, -10],
      valueTicks: [-40, -30, -20, -10],
    });
  });

  it("ticks every 50 across a span wider than 120", () => {
    expect(peerAxis([rowAt(-60, 130)])).toEqual({
      domain: [-100, 150],
      valueTicks: [-100, -50, 0, 50, 100, 150],
    });
  });

  it("draws one band of ten for a flat line at the top", () => {
    expect(peerAxis([rowAt(100, 100)])).toEqual({
      domain: [90, 100],
      valueTicks: [90, 100],
    });
  });
});
