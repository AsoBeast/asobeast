import { describe, expect, it } from "vitest";
import type { AppListItem } from "@asobeast/shared";
import { appFacetLabels } from "./app-facet";

const app = (id: string, over: Partial<AppListItem> = {}): AppListItem => ({
  id,
  store: "APP_STORE",
  country: "us",
  name: "Nimbus",
  iconUrl: null,
  ratingAvg: null,
  ratingCount: null,
  capturedAt: null,
  trackedKeywordCount: 0,
  competitorCount: 0,
  groupId: null,
  folderId: null,
  ...over,
});

describe("appFacetLabels", () => {
  it("names the store and the market of every app", () => {
    const apps = [
      app("a"),
      app("b", { name: null, store: "GOOGLE_PLAY", country: "de" }),
    ];

    expect([...appFacetLabels(apps, ["a"])]).toEqual([
      ["a", "Nimbus · App Store · US"],
      ["b", "Untitled app · Google Play · DE"],
    ]);
  });

  it("keeps a chosen app that is gone or not loaded yet by its id", () => {
    expect([...appFacetLabels([app("a")], ["gone"]).keys()]).toEqual([
      "a",
      "gone",
    ]);
    expect([...appFacetLabels(undefined, ["gone"])]).toEqual([
      ["gone", "gone"],
    ]);
  });
});
