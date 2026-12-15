import type { ActionEvidence } from "@asobeast/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { UTC_DAYS_NOTE } from "@/lib/utc-day";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { ACTIONS } from "../../../e2e/fixtures.mts";
import { ActionEvidencePanel } from "./ActionEvidencePanel";

function evidenceOf(id: string): ActionEvidence {
  const evidence = ACTIONS.find((item) => item.id === id)?.evidence;
  if (!evidence) throw new Error(`no evidence for ${id}`);
  return evidence;
}

const panel = (evidence: ActionEvidence, seenAt?: string) =>
  renderToStaticMarkup(
    <ViewerZoneProvider clock="12h" zone="Pacific/Kiritimati">
      <ActionEvidencePanel evidence={evidence} seenAt={seenAt} />
    </ViewerZoneProvider>,
  );

describe("ActionEvidencePanel", () => {
  it("says its days are UTC when it shows the day of a change", () => {
    expect(panel(evidenceOf("act-drop"))).toContain(`>${UTC_DAYS_NOTE}</span>`);
  });

  it("says its days are UTC when it shows the day a lasting drop was reported", () => {
    const lasting = Object.assign({}, evidenceOf("act-conversion"), {
      since: "2026-10-06",
    });

    expect(panel(lasting, "2026-10-14T03:00:00.000Z")).toContain(
      `>${UTC_DAYS_NOTE}</span>`,
    );
  });

  it("adds no note to evidence without a day", () => {
    expect(panel(evidenceOf("act-prune"))).not.toContain(UTC_DAYS_NOTE);
  });
});
