import { describe, expect, it } from "vitest";
import { opensPageHere } from "./page-link";

const CURRENT = "https://aso.example.com/alerts?app=app-1";

const CLICK = {
  button: 0,
  metaKey: false,
  ctrlKey: false,
  shiftKey: false,
  altKey: false,
};

const link = (href: string) => ({ href, target: "", download: false });

const PAGE = link("https://aso.example.com/actions");

describe("opensPageHere", () => {
  it.each([
    ["another page", PAGE],
    [
      "the same page with other filters",
      link("https://aso.example.com/alerts"),
    ],
    ["the page itself", link(CURRENT)],
    [
      "a section of another page",
      link("https://aso.example.com/settings#plan"),
    ],
    ["a link that names this tab", { ...PAGE, target: "_self" }],
  ])("holds %s", (_name, target) => {
    expect(opensPageHere(CLICK, target, CURRENT)).toBe(true);
  });

  it.each([
    ["a section of this page", link(`${CURRENT}#main`)],
    ["another site", link("https://docs.asobeast.com/guides")],
    ["an email address", link("mailto:help@example.com")],
    ["a link without an address", link("")],
    ["a new tab", { ...PAGE, target: "_blank" }],
    ["a download", { ...PAGE, download: true }],
  ])("leaves %s alone", (_name, target) => {
    expect(opensPageHere(CLICK, target, CURRENT)).toBe(false);
  });

  it.each([
    { button: 1 },
    { metaKey: true },
    { ctrlKey: true },
    { shiftKey: true },
    { altKey: true },
  ])("leaves a click with %o to the browser", (modifier) => {
    expect(opensPageHere({ ...CLICK, ...modifier }, PAGE, CURRENT)).toBe(false);
  });
});
