import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { AddedCell } from "./AddedCell";

const TRACKED_AT = "2026-07-11T03:00:00.000Z";

const added = (zone: string, trackedAt: string | null): string =>
  renderToStaticMarkup(
    <ViewerZoneProvider clock="12h" zone={zone}>
      <AddedCell trackedAt={trackedAt} />
    </ViewerZoneProvider>,
  );

describe("AddedCell", () => {
  it("shows the viewer's day the keyword was added", () => {
    const markup = added("America/Los_Angeles", TRACKED_AT);

    expect(markup).toContain(`dateTime="${TRACKED_AT}"`);
    expect(markup).toContain('<span aria-hidden="true">Jul 10, 2026</span>');
  });

  it("shows the utc day to a viewer in utc", () => {
    expect(added("UTC", TRACKED_AT)).toBe(
      `<time dateTime="${TRACKED_AT}" class="numeric whitespace-nowrap"><span>Jul 11, 2026</span></time>`,
    );
  });

  it("says an unknown day", () => {
    expect(added("UTC", null)).toContain('aria-label="Added: unknown"');
  });
});
