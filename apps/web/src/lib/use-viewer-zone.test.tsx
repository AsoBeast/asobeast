import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  useClockFormat,
  useViewerZone,
  ViewerZoneProvider,
} from "./use-viewer-zone";

function Probe() {
  return <span>{useViewerZone()}</span>;
}

function ClockProbe() {
  return <span>{useClockFormat()}</span>;
}

describe("useViewerZone", () => {
  it("answers UTC outside any provider", () => {
    expect(renderToStaticMarkup(<Probe />)).toBe("<span>UTC</span>");
  });

  it("answers the cookie zone on the server, whatever the host zone", () => {
    expect(
      renderToStaticMarkup(
        <ViewerZoneProvider zone="Asia/Tokyo" clock="12h">
          <Probe />
        </ViewerZoneProvider>,
      ),
    ).toBe("<span>Asia/Tokyo</span>");
  });

  it("answers the cookie clock on the server, whatever the host convention", () => {
    expect(
      renderToStaticMarkup(
        <ViewerZoneProvider zone="UTC" clock="24h">
          <ClockProbe />
        </ViewerZoneProvider>,
      ),
    ).toBe("<span>24h</span>");
  });

  it("answers a 12 hour clock outside any provider", () => {
    expect(renderToStaticMarkup(<ClockProbe />)).toBe("<span>12h</span>");
  });
});
