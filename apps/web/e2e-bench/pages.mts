import type { Locator, Page } from "@playwright/test";
import type { PageIds, Persona } from "./personas.mts";

export interface PageCase {
  key: string;
  persona: Persona;
  path: (ids: PageIds) => string;
  ready: (page: Page) => Locator;
}

const firstKeywordRow = (page: Page) =>
  page.locator("[data-keyword-sheet]").first();

export const PAGE_CASES: PageCase[] = [
  {
    key: "keywords",
    persona: "operator",
    path: (ids) => `/apps/${ids.operatorApp}/keywords`,
    ready: firstKeywordRow,
  },
  {
    key: "keywords play",
    persona: "operator",
    path: (ids) => `/apps/${ids.operatorPlayApp}/keywords`,
    ready: firstKeywordRow,
  },
  {
    key: "rankings",
    persona: "operator",
    path: (ids) => `/apps/${ids.operatorApp}/rankings`,
    ready: (page) =>
      page
        .getByRole("table", { name: /^Charted keywords/ })
        .getByRole("row")
        .nth(1),
  },
  {
    key: "rankings compare",
    persona: "operator",
    path: (ids) => `/apps/${ids.operatorApp}/rankings?view=compare`,
    ready: (page) => page.getByRole("tablist", { name: "Keywords that moved" }),
  },
  {
    key: "competitors",
    persona: "operator",
    path: (ids) => `/apps/${ids.operatorApp}/competitors`,
    ready: (page) =>
      page
        .getByRole("table", { name: /^Your keyword positions compared/ })
        .getByRole("row")
        .nth(1),
  },
  {
    key: "overview",
    persona: "operator",
    path: (ids) => `/apps/${ids.operatorApp}`,
    ready: (page) =>
      page
        .locator("main")
        .filter({
          has: page
            .locator('[data-slot="stat-tile"]')
            .filter({ hasText: /of [\d,]+ tracked/ }),
        })
        .filter({
          has: page.getByRole("region", {
            name: "Search visibility over time",
          }),
        }),
  },
  {
    key: "metadata",
    persona: "operator",
    path: (ids) => `/apps/${ids.operatorApp}/metadata`,
    ready: (page) =>
      page.getByRole("textbox", { name: "Keyword field" }).first(),
  },
  {
    key: "actions",
    persona: "operator",
    path: () => "/actions",
    ready: (page) =>
      page.getByRole("button", { name: /^More actions for / }).first(),
  },
  {
    key: "alerts",
    persona: "operator",
    path: () => "/alerts",
    ready: (page) =>
      page.getByRole("main").getByRole("region").getByRole("listitem").first(),
  },
  {
    key: "reviews",
    persona: "operator",
    path: () => "/reviews",
    ready: (page) => page.getByRole("main").getByRole("article").first(),
  },
];
