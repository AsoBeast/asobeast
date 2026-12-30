import { afterEach, describe, expect, it, vi } from "vitest";
import { reportReads } from "./report-reads";

describe("reportReads", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reads the same days on the server and in the browser after midnight", () => {
    const app = { id: "app-1", country: "us" };
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-31T23:59:59.000Z"));
    const onServer = reportReads(app, "2026-03-31");
    vi.setSystemTime(new Date("2026-04-01T00:00:01.000Z"));
    const inBrowser = reportReads(app, "2026-03-31");

    expect(inBrowser.visibility.queryKey).toEqual(onServer.visibility.queryKey);
    expect(JSON.stringify(onServer.visibility.queryKey)).toContain(
      "2026-03-01",
    );
  });

  it("leaves no figure to refresh alone", () => {
    const { progress, ...figures } = reportReads(
      { id: "app-1", country: "us" },
      "2026-03-31",
    );

    for (const figure of Object.values(figures)) {
      expect(figure).toMatchObject({
        staleTime: "static",
        refetchInterval: false,
      });
    }
    expect(progress).not.toHaveProperty("staleTime");
  });
});
