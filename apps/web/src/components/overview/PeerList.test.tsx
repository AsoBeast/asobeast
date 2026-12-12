import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { PeerComparisonApp } from "@asobeast/shared";
import { PeerList } from "./PeerList";

const peer = (
  storeAppId: string,
  pooled: boolean,
  sameDeveloper = false,
): PeerComparisonApp => ({
  storeAppId,
  title: storeAppId,
  iconUrl: null,
  competitorId: null,
  keywords: 5,
  sameDeveloper,
  pooled,
  share: null,
  change: null,
});

const label = (peers: PeerComparisonApp[]) =>
  renderToStaticMarkup(<PeerList peers={peers} />);

describe("PeerList", () => {
  it("counts the peers when every listed app is in the peers' line", () => {
    expect(
      label([peer("a", true), peer("b", true), peer("c", true)]),
    ).toContain("<span>Show the 3 peers</span>");
  });

  it("names one peer in the singular", () => {
    expect(label([peer("a", true)])).toContain("<span>Show the 1 peer</span>");
  });

  it("says how many listed apps the peers' line holds when some are left out", () => {
    expect(
      label([
        peer("a", true),
        peer("b", true),
        peer("c", true),
        peer("d", false, true),
        peer("e", false),
      ]),
    ).toContain("<span>Show the 5 apps, 3 in the peers&#x27; line</span>");
  });

  it("says no listed app is in the peers' line when none is", () => {
    expect(label([peer("a", false), peer("b", false, true)])).toContain(
      "<span>Show the 2 apps, none in the peers&#x27; line</span>",
    );
  });
});
