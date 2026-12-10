import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { StoreFieldNotice } from "./KeywordFieldEditor";

const render = (at: string | null) =>
  renderToStaticMarkup(
    <ViewerZoneProvider clock="12h" zone="America/Los_Angeles">
      <StoreFieldNotice sync={{ at, version: null, error: null }} />
    </ViewerZoneProvider>,
  );

describe("StoreFieldNotice", () => {
  it("keeps the last read in its own element a translator can replace", () => {
    const markup = render("2026-07-04T04:00:00.000Z");

    expect(markup).toContain(
      "<span>Imported from App Store Connect · last read </span>",
    );
    expect(markup).toContain(
      '<span aria-hidden="true">Jul 3, 2026, 9:00 PM UTC-7</span>',
    );
    expect(markup).toContain("</time><span>.</span>");
  });

  it("keeps a field never read in its own element", () => {
    expect(render(null)).toContain(
      "<span>Imported from App Store Connect · waiting for its first read.</span>",
    );
  });
});
