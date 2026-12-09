import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { ActionSnoozeMenu, snoozeUntil } from "./ActionSnoozeMenu";

const SNOOZED_AT = Date.parse("2026-07-04T00:30:00.000Z");

const wakeButton = (zone: string) =>
  renderToStaticMarkup(
    <ViewerZoneProvider clock="12h" zone={zone}>
      <ActionSnoozeMenu
        status="SNOOZED"
        snoozedUntil={snoozeUntil(7, SNOOZED_AT)}
        busy={false}
        onSnooze={() => {}}
        onWake={() => {}}
      />
    </ViewerZoneProvider>,
  );

describe("ActionSnoozeMenu", () => {
  it.each([
    ["America/Los_Angeles", "Wakes Jul 10, 2026"],
    ["Pacific/Kiritimati", "Wakes Jul 11, 2026"],
    ["UTC", "Wakes Jul 11, 2026"],
  ])(
    "names the wake day of a week's snooze as the viewer in %s reads it",
    (zone, label) => {
      expect(wakeButton(zone)).toContain(`<span>${label}</span>`);
    },
  );
});
