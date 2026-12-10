import { renderToStaticMarkup } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import type { ApiTokenItem } from "@asobeast/shared";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { phoneLine, TokensTable } from "./TokensTable";

const TOKEN: ApiTokenItem = {
  id: "token-1",
  name: "ci",
  prefix: "asb_9f2c41",
  scope: "read",
  expiresAt: "2026-07-11T03:00:00.000Z",
  expired: false,
  lastUsedAt: "2026-07-10T11:00:00.000Z",
  usageCount: 3,
  createdAt: "2026-07-01T03:00:00.000Z",
};

describe("phoneLine", () => {
  it.each([
    [
      "America/Los_Angeles",
      "Expires Jul 10, 2026 · last used Jul 10, 2026 · created Jun 30, 2026",
    ],
    [
      "Pacific/Kiritimati",
      "Expires Jul 11, 2026 · last used Jul 11, 2026 · created Jul 1, 2026",
    ],
    [
      "UTC",
      "Expires Jul 11, 2026 · last used Jul 10, 2026 · created Jul 1, 2026",
    ],
  ])("words the token's days in %s", (zone, line) => {
    expect(phoneLine(TOKEN, zone)).toBe(line);
  });

  it("says a token that never expires and was never used", () => {
    expect(
      phoneLine({ ...TOKEN, expiresAt: null, lastUsedAt: null }, "UTC"),
    ).toBe("Never expires · never used · created Jul 1, 2026");
  });
});

describe("TokensTable", () => {
  it("dates the expiry, the last use and the creation in the viewer's zone", () => {
    const markup = renderToStaticMarkup(
      <QueryClientProvider client={new QueryClient()}>
        <ViewerZoneProvider clock="12h" zone="America/Los_Angeles">
          <TokensTable tokens={[TOKEN]} />
        </ViewerZoneProvider>
      </QueryClientProvider>,
    );

    expect(markup).toContain('dateTime="2026-07-11T03:00:00.000Z"');
    expect(markup).toContain('dateTime="2026-07-10T11:00:00.000Z"');
    expect(markup).toContain('dateTime="2026-07-01T03:00:00.000Z"');
    expect(markup).toContain(">Jul 10, 2026<");
    expect(markup).toContain(">Jun 30, 2026<");
    expect(markup).toContain("<span>created </span>");
  });
});
