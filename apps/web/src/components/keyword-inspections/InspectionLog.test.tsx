import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { KeywordInspectionSummary } from "@asobeast/shared";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { InspectionLog } from "./InspectionLog";

const done: KeywordInspectionSummary = {
  id: "insp-done",
  keywordId: "kw-1",
  keyword: "pomodoro",
  store: "APP_STORE",
  country: "us",
  status: "DONE",
  requestedAt: "2026-07-04T00:20:00.000Z",
  startedAt: "2026-07-04T00:21:00.000Z",
  completedAt: "2026-07-04T00:30:00.000Z",
  volume: 40,
  difficulty100: 30,
  opportunity: 55,
  resultCount: 200,
};

const pending: KeywordInspectionSummary = {
  ...done,
  id: "insp-pending",
  keyword: "focus",
  status: "PENDING",
  requestedAt: "2026-07-03T12:00:00.000Z",
  startedAt: null,
  completedAt: null,
};

const render = (zone: string, items: KeywordInspectionSummary[]) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ViewerZoneProvider clock="12h" zone={zone}>
        <InspectionLog
          items={items}
          selected={null}
          onSelect={() => {}}
          onDeleted={() => {}}
        />
      </ViewerZoneProvider>
    </QueryClientProvider>,
  );

describe("InspectionLog", () => {
  it.each([
    ["America/Los_Angeles", "Jul 3", "Jul 3, 2026, 5:20 PM UTC-7"],
    ["UTC", "Jul 4", "Jul 4, 2026, 12:20 AM UTC"],
  ])(
    "dates a finished inspection by its local day in %s",
    (zone, day, moment) => {
      const markup = render(zone, [done]);

      expect(markup).toContain(`>${day}</span>`);
      expect(markup).toContain(` · ${day}</span>`);
      expect(markup).toContain(`from ${moment}`);
    },
  );

  it.each([
    ["Pacific/Kiritimati", "Jul 4"],
    ["UTC", "Jul 3"],
  ])("dates a running inspection by its local day in %s", (zone, day) => {
    const markup = render(zone, [pending]);

    expect(markup).toContain(`>${day}</span>`);
    expect(markup).toContain(` · ${day}</span>`);
  });
});
