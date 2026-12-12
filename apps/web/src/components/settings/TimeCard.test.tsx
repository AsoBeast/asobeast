import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { AuthUser } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { authMeKey } from "@/lib/queries";
import { NO_TIME_PREFERENCE, type TimePreference } from "@/lib/time-preference";
import { StoredTimeProvider, ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { TimeCard } from "./TimeCard";

const AUTH_USER: AuthUser = {
  id: "u1",
  email: "owner@example.com",
  emailVerified: true,
  name: "Owner",
  role: "owner",
  plan: "pro",
  trialEndsAt: null,
  planExpiresAt: null,
  entitled: true,
  platformOperator: false,
};

function firstRender(
  preferred: TimePreference,
  cached?: AuthUser,
  zoneKnown = true,
): string {
  const client = new QueryClient({
    defaultOptions: { queries: { staleTime: Infinity, retry: false } },
  });
  if (cached) client.setQueryData(authMeKey, cached);
  return renderToStaticMarkup(
    <ViewerZoneProvider
      zone={zoneKnown ? "America/Los_Angeles" : "UTC"}
      zoneKnown={zoneKnown}
      clock="12h"
      preferred={preferred}
    >
      <QueryClientProvider client={client}>
        <StoredTimeProvider>
          <TimeCard />
        </StoredTimeProvider>
      </QueryClientProvider>
    </ViewerZoneProvider>,
  );
}

describe("TimeCard", () => {
  it("names the zone the page started with while an account read already sits in the cache", () => {
    const markup = firstRender(NO_TIME_PREFERENCE, {
      ...AUTH_USER,
      timeZone: "Europe/Warsaw",
    });

    expect(markup).toContain("Automatic (America/Los_Angeles, UTC-");
    expect(markup).not.toContain("Europe/Warsaw");
  });

  it("names no zone for Automatic before the browser's zone is known", () => {
    const markup = firstRender(NO_TIME_PREFERENCE, undefined, false);

    expect(markup).toMatch(/>Automatic<\/span>/);
    expect(markup).not.toContain("Automatic (UTC");
  });

  it("names a stored zone the page started with", () => {
    expect(
      firstRender({ timeZone: "Europe/Warsaw", clockFormat: null }),
    ).toContain("Europe/Warsaw");
  });

  it("names a stored zone this engine cannot read", () => {
    expect(
      firstRender({ timeZone: "Mars/Olympus", clockFormat: null }),
    ).toContain("Mars/Olympus");
  });
});
