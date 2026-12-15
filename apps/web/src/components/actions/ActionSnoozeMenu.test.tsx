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

describe("snoozeUntil", () => {
  it("ends a week's snooze at the start of the UTC day it names, so that day's daily run wakes it", () => {
    expect(snoozeUntil(7, Date.parse("2026-12-11T17:39:00.000Z"))).toBe(
      "2026-12-18T00:00:00.000Z",
    );
  });

  it("caps the snooze at the longest the server accepts", () => {
    expect(snoozeUntil(120, Date.parse("2026-12-11T17:39:00.000Z"))).toBe(
      "2027-03-11T00:00:00.000Z",
    );
  });
});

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
