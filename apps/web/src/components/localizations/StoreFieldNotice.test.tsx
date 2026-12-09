import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { StoreFieldNotice } from "./KeywordFieldEditor";

const render = (at: string | null) =>
  renderToStaticMarkup(
    <ViewerZoneProvider zone="America/Los_Angeles">
      <StoreFieldNotice sync={{ at, version: null, error: null }} />
    </ViewerZoneProvider>,
  );

describe("StoreFieldNotice", () => {
  it("keeps the last read in its own element a translator can replace", () => {
    expect(render("2026-07-04T04:00:00.000Z")).toContain(
      "<span>Imported from App Store Connect · last read Jul 3, 2026, 9:00 PM UTC-7.</span>",
    );
  });

  it("keeps a field never read in its own element", () => {
    expect(render(null)).toContain(
      "<span>Imported from App Store Connect · waiting for its first read.</span>",
    );
  });
});
