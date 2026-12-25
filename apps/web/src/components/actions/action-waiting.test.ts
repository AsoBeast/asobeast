import type { ActionItem } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { ACTIONS } from "../../../e2e/fixtures.mts";
import { actionKind } from "./action-waiting";

const uncovered = ACTIONS.find((item) => item.id === "act-uncovered")!;

const because = (reason: object): ActionItem => ({
  ...uncovered,
  evidence: { ...uncovered.evidence, ...reason } as ActionItem["evidence"],
});

describe("actionKind", () => {
  it("names the rule of an action that can be done", () => {
    expect(actionKind(uncovered)).toBe(
      "Add a high-opportunity keyword to your metadata",
    );
  });

  it.each([{ blockedBy: ["ads-claim"] }, { heldBy: "serp.hold_volatile" }])(
    "never says to add a keyword that waits because of %j",
    (reason) => {
      expect(actionKind(because(reason))).toBe("A keyword on hold");
    },
  );

  it("keeps the question about another app's name", () => {
    expect(actionKind(because({ blockedBy: ["possible-brand"] }))).toBe(
      "Check whether a keyword is another app's name",
    );
  });
});
