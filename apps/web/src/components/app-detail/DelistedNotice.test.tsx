import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AppDetail } from "@asobeast/shared";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import { DelistedNotice } from "./DelistedNotice";

const SINCE = "2026-10-20T23:59:00.000Z";

const detail = (over: Partial<AppDetail> = {}): AppDetail => ({
  id: "app-1",
  store: "APP_STORE",
  storeAppId: "471112395",
  country: "de",
  name: "Gone",
  iconUrl: null,
  createdAt: "2026-09-01T00:00:00.000Z",
  searchable: true,
  latestSnapshot: null,
  competitors: [],
  group: null,
  folderId: null,
  isCompetitor: false,
  delistedAt: SINCE,
  ...over,
});

const text = (app: AppDetail, zone = "UTC") =>
  renderToStaticMarkup(
    <ViewerZoneProvider zone={zone}>
      <DelistedNotice detail={app} since={SINCE} />
    </ViewerZoneProvider>,
  );

const words = (markup: string): string => markup.replace(/<[^>]+>/g, "");

describe("DelistedNotice", () => {
  it("names the store, the store id, the storefront and the UTC day", () => {
    const markup = text(detail());

    expect(markup).toContain("No longer listed on App Store");
    expect(words(markup)).toContain(
      "Since Oct 20, 2026, App Store answers that it has no app 471112395 in Germany.",
    );
  });

  it("names the viewer's day the store stopped listing the app", () => {
    const markup = text(detail(), "Pacific/Kiritimati");

    expect(markup).toContain(`dateTime="${SINCE}"`);
    expect(markup).toContain('<span aria-hidden="true">Oct 21, 2026</span>');
  });

  it("names Google Play for a Play app", () => {
    expect(
      text(detail({ store: "GOOGLE_PLAY", storeAppId: "com.example.gone" })),
    ).toContain("Google Play answers that it has no app com.example.gone");
  });

  it("sends an app to the dashboard and a competitor to its app", () => {
    expect(text(detail())).toContain(
      "If it is gone for good, delete it from the dashboard.",
    );
    expect(text(detail({ isCompetitor: true }))).toContain(
      "If it is gone for good, remove it from the competitors of the app that tracks it.",
    );
  });
});
