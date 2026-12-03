import type { FunnelSpike, FunnelSpikeReport } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  spikeMarks,
  spikePeaks,
  spikeSentence,
  spikesWithin,
} from "./funnel-spikes";

const spike = (overrides: Partial<FunnelSpike>): FunnelSpike => ({
  signal: "browse",
  from: "2026-11-29",
  to: "2026-11-30",
  peak: { date: "2026-11-30", value: 18_612 },
  usual: 0,
  ...overrides,
});

const INSTALLS = spike({
  signal: "install",
  peak: { date: "2026-11-30", value: 84 },
  usual: 21.5,
});

const NEW_MARKET = spike({
  signal: "newMarket",
  peak: { date: "2026-11-30", value: 24 },
});

describe("spikeSentence", () => {
  it("names the peak, its day and the usual level", () => {
    expect(spikeSentence(spike({}), "APP_STORE")).toBe(
      "Browse impressions peaked at 18,612 on Nov 30, usually almost none.",
    );
    expect(spikeSentence(INSTALLS, "APP_STORE")).toBe(
      "Get taps peaked at 84 on Nov 30, usually about 22.",
    );
  });

  it("uses the words google play reports", () => {
    expect(spikeSentence(spike({ usual: 10 }), "GOOGLE_PLAY")).toBe(
      "Browse visitors peaked at 18,612 on Nov 30, usually about 10.",
    );
    expect(spikeSentence(INSTALLS, "GOOGLE_PLAY")).toBe(
      "Acquisitions peaked at 84 on Nov 30, usually about 22.",
    );
  });

  it("names the first activity of a market", () => {
    expect(spikeSentence(NEW_MARKET, "APP_STORE")).toBe(
      "First impressions here in 90 days, 24 on Nov 30.",
    );
    expect(spikeSentence(NEW_MARKET, "GOOGLE_PLAY")).toBe(
      "First store listing visitors here in 90 days, 24 on Nov 30.",
    );
  });
});

describe("spikesWithin", () => {
  it("keeps the runs that touch the window", () => {
    const window = { from: "2026-11-30", to: "2026-12-02" };
    const starting = spike({ from: "2026-12-02", to: "2026-12-04" });
    const before = spike({ from: "2026-11-20", to: "2026-11-29" });
    const after = spike({ from: "2026-12-03", to: "2026-12-03" });

    expect(spikesWithin([after, starting, spike({}), before], window)).toEqual([
      starting,
      spike({}),
    ]);
  });
});

describe("spikePeaks", () => {
  it("puts a peak on the figure that carries it", () => {
    const spikes = [
      spike({ peak: { date: "2026-11-30", value: 9 } }),
      spike({ signal: "install", peak: { date: "2026-11-12", value: 9 } }),
    ];

    expect(spikePeaks(spikes, "APP_STORE", "impressions")).toEqual([
      "2026-11-30",
    ]);
    expect(spikePeaks(spikes, "GOOGLE_PLAY", "pageViews")).toEqual([
      "2026-11-30",
    ]);
    expect(spikePeaks(spikes, "APP_STORE", "gets")).toEqual(["2026-11-12"]);
    expect(spikePeaks(spikes, "APP_STORE", "pageViews")).toEqual([]);
  });

  it("names a day once, the oldest first", () => {
    const spikes = [
      spike({}),
      NEW_MARKET,
      spike({
        peak: { date: "2026-11-12", value: 60 },
      }),
    ];

    expect(spikePeaks(spikes, "APP_STORE", "impressions")).toEqual([
      "2026-11-12",
      "2026-11-30",
    ]);
  });
});

describe("spikeMarks", () => {
  const report = (spikes: FunnelSpike[]): FunnelSpikeReport => ({
    appId: "app-1",
    store: "APP_STORE",
    country: null,
    connected: true,
    judgedThrough: "2026-11-30",
    spikes,
  });

  it("marks the first day of each run", () => {
    const earlier = spike({
      from: "2026-11-12",
      peak: { date: "2026-11-12", value: 60 },
    });

    expect(spikeMarks(report([spike({}), earlier]))).toEqual([
      {
        date: "2026-11-29",
        kind: "spike",
        lines: [
          "Browse impressions peaked at 18,612 on Nov 30, usually almost none.",
        ],
      },
      {
        date: "2026-11-12",
        kind: "spike",
        lines: [
          "Browse impressions peaked at 60 on Nov 12, usually almost none.",
        ],
      },
    ]);
  });

  it("puts two signals of one day in one mark", () => {
    const marks = spikeMarks(report([INSTALLS, spike({})]));

    expect(marks).toHaveLength(1);
    expect(marks[0].lines).toHaveLength(2);
  });

  it("marks nothing without a connection", () => {
    expect(
      spikeMarks({ ...report([]), connected: false, judgedThrough: null }),
    ).toEqual([]);
  });
});
