import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ViewerZoneProvider } from "@/lib/use-viewer-zone";
import type { MomentForm } from "@/lib/moment-phrase";
import { LocalTime } from "./LocalTime";

const T1 = "2026-07-11T03:00:00.000Z";

const render = (
  zone: string,
  value: string | null,
  form?: MomentForm,
): string =>
  renderToStaticMarkup(
    <ViewerZoneProvider clock="12h" zone={zone}>
      <LocalTime value={value} form={form} />
    </ViewerZoneProvider>,
  );

describe("LocalTime", () => {
  it("shows the local moment and names its utc equivalent", () => {
    const full = "Jul 10, 2026, 8:00 PM UTC-7 (Jul 11, 2026, 3:00 AM UTC)";

    expect(render("America/Los_Angeles", T1)).toBe(
      `<time dateTime="${T1}" title="${full}"><span aria-hidden="true">Jul 10, 2026, 8:00 PM UTC-7</span><span class="sr-only">${full}</span></time>`,
    );
  });

  it.each<[MomentForm, string]>([
    ["moment", "Jul 11, 2026, 3:00 AM UTC"],
    ["date", "Jul 11, 2026"],
  ])("keeps a single %s for a viewer in UTC", (form, shown) => {
    expect(render("UTC", T1, form)).toBe(
      `<time dateTime="${T1}"><span>${shown}</span></time>`,
    );
  });

  it.each(["", null])("shows a dash and no time for %j", (value) => {
    expect(render("America/Los_Angeles", value)).toBe("<span>—</span>");
  });
});
