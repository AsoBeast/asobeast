import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { NO_TIME_PREFERENCE, type TimePreference } from "./time-preference";
import {
  PreferredTimeProvider,
  StoredTimeProvider,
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

function renderSignedIn(preferred: TimePreference, children: ReactNode) {
  return renderToStaticMarkup(
    <ViewerZoneProvider
      zone="America/Los_Angeles"
      clock="12h"
      preferred={preferred}
    >
      <QueryClientProvider client={new QueryClient()}>
        <StoredTimeProvider>{children}</StoredTimeProvider>
      </QueryClientProvider>
    </ViewerZoneProvider>,
  );
}

describe("a stored time zone and clock", () => {
  it("wins over the cookie on the server", () => {
    expect(
      renderSignedIn(
        { timeZone: "Europe/Warsaw", clockFormat: "24h" },
        <>
          <Probe />
          <ClockProbe />
        </>,
      ),
    ).toBe("<span>Europe/Warsaw</span><span>24h</span>");
  });

  it("leaves the cookie zone for a stored zone this engine cannot read", () => {
    expect(
      renderSignedIn(
        { timeZone: "Mars/Olympus", clockFormat: null },
        <Probe />,
      ),
    ).toBe("<span>America/Los_Angeles</span>");
  });

  it("leaves the cookie zone and clock without a stored choice", () => {
    expect(
      renderSignedIn(
        NO_TIME_PREFERENCE,
        <>
          <Probe />
          <ClockProbe />
        </>,
      ),
    ).toBe("<span>America/Los_Angeles</span><span>12h</span>");
  });
});

describe("PreferredTimeProvider", () => {
  it("hands a layout's stored choice to the hooks on the server, keeping the cookie's zone and clock", () => {
    expect(
      renderToStaticMarkup(
        <ViewerZoneProvider zone="America/Los_Angeles" clock="24h">
          <PreferredTimeProvider
            preferred={{ timeZone: "Europe/Warsaw", clockFormat: null }}
          >
            <Probe />
            <ClockProbe />
          </PreferredTimeProvider>
        </ViewerZoneProvider>,
      ),
    ).toBe("<span>Europe/Warsaw</span><span>24h</span>");
  });

  it("leaves the cookie's zone for a stored zone this engine cannot read", () => {
    expect(
      renderToStaticMarkup(
        <ViewerZoneProvider zone="America/Los_Angeles" clock="12h">
          <PreferredTimeProvider
            preferred={{ timeZone: "Mars/Olympus", clockFormat: null }}
          >
            <Probe />
          </PreferredTimeProvider>
        </ViewerZoneProvider>,
      ),
    ).toBe("<span>America/Los_Angeles</span>");
  });

  it("leaves the cookie's zone without a stored choice", () => {
    expect(
      renderToStaticMarkup(
        <ViewerZoneProvider zone="America/Los_Angeles" clock="12h">
          <PreferredTimeProvider preferred={NO_TIME_PREFERENCE}>
            <Probe />
          </PreferredTimeProvider>
        </ViewerZoneProvider>,
      ),
    ).toBe("<span>America/Los_Angeles</span>");
  });
});
