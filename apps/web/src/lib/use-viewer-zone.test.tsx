import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { useViewerZone, ViewerZoneProvider } from "./use-viewer-zone";

function Probe() {
  return <span>{useViewerZone()}</span>;
}

describe("useViewerZone", () => {
  it("answers UTC outside any provider", () => {
    expect(renderToStaticMarkup(<Probe />)).toBe("<span>UTC</span>");
  });

  it("answers the cookie zone on the server, whatever the host zone", () => {
    expect(
      renderToStaticMarkup(
        <ViewerZoneProvider zone="Asia/Tokyo">
          <Probe />
        </ViewerZoneProvider>,
      ),
    ).toBe("<span>Asia/Tokyo</span>");
  });
});
