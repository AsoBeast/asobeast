import { describe, expect, it } from "vitest";
import { appWithSecondMarket } from "./second-market.mts";

describe("appWithSecondMarket", () => {
  it("opens the first app when it has a second market", () => {
    expect(
      appWithSecondMarket([
        { id: "app-store", markets: ["us", "gb"] },
        { id: "play", markets: ["us", "de"] },
      ]),
    ).toEqual({ app: "app-store", opened: "us", next: "gb" });
  });

  it("moves on to an app that has one", () => {
    expect(
      appWithSecondMarket([
        { id: "app-store", markets: ["us"] },
        { id: "play", markets: ["us", "gb", "de"] },
      ]),
    ).toEqual({ app: "play", opened: "us", next: "gb" });
  });

  it("refuses apps that all stay in one market", () => {
    expect(() =>
      appWithSecondMarket([
        { id: "app-store", markets: ["us"] },
        { id: "play", markets: [] },
      ]),
    ).toThrow("no operator app tracks keywords in a second market");
  });
});
