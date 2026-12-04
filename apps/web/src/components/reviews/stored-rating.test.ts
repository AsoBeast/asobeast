import { describe, expect, it } from "vitest";
import type { AppDetail, AppSnapshotDetail } from "@asobeast/shared";
import { storedRating } from "./stored-rating";

const snapshot: AppSnapshotDetail = {
  id: "snap-1",
  title: "Focus Timer",
  subtitle: null,
  summary: null,
  ratingAvg: 4.6,
  ratingCount: 120,
  installs: null,
  price: 0,
  version: "1.0",
  capturedAt: "2026-11-24T06:00:00.000Z",
  developer: null,
  description: "Plan your day.",
};

const appWith = (
  rating: Pick<AppSnapshotDetail, "ratingAvg" | "ratingCount">,
  overrides: Partial<AppDetail> = {},
): AppDetail => ({
  id: "app-1",
  store: "APP_STORE",
  storeAppId: "123",
  country: "us",
  name: "Focus Timer",
  iconUrl: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  searchable: true,
  latestSnapshot: { ...snapshot, ...rating },
  competitors: [],
  group: null,
  folderId: null,
  ...overrides,
});

describe("storedRating", () => {
  it("reads the average and count of a rated app", () => {
    expect(storedRating(appWith({ ratingAvg: 4.6, ratingCount: 120 }))).toEqual(
      { store: "APP_STORE", average: 4.6, count: 120 },
    );
  });

  it("starts an app nobody has rated from no ratings", () => {
    expect(storedRating(appWith({ ratingAvg: null, ratingCount: 0 }))).toEqual({
      store: "APP_STORE",
      average: 0,
      count: 0,
    });
  });

  it.each([
    ["no count", { ratingAvg: null, ratingCount: null }],
    ["a count without an average", { ratingAvg: null, ratingCount: 12 }],
  ])("reads nothing for %s", (_, rating) => {
    expect(storedRating(appWith(rating))).toBeNull();
  });

  it("reads nothing for a competitor", () => {
    expect(
      storedRating(
        appWith({ ratingAvg: 4.6, ratingCount: 120 }, { isCompetitor: true }),
      ),
    ).toBeNull();
  });
});
