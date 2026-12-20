import { contrastViolations, THEMES } from "./contrast-check.mts";
import { test as signedOut } from "./reporting.mts";
import {
  SIGNED_IN_ROUTES,
  SIGNED_OUT_ROUTES,
  TRIAL_ROUTES,
  seedCookies,
} from "./routes.mts";
import { expect, test } from "./session.mts";

for (const theme of THEMES) {
  for (const [name, path] of SIGNED_IN_ROUTES) {
    test(`${name} has no contrast violation in the ${theme} theme`, async ({
      page,
    }) => {
      expect(await contrastViolations(page, theme, path)).toEqual([]);
    });
  }

  for (const [name, path, cookies] of TRIAL_ROUTES) {
    test(`${name} has no contrast violation in the ${theme} theme`, async ({
      page,
      context,
    }) => {
      await seedCookies(context, cookies);
      expect(await contrastViolations(page, theme, path)).toEqual([]);
    });
  }

  test(`the workspace details sheet has no contrast violation in the ${theme} theme`, async ({
    page,
  }) => {
    expect(
      await contrastViolations(
        page,
        theme,
        "/admin/workspaces?workspace=ws_ana",
        (sheetPage) =>
          sheetPage
            .getByRole("dialog", { name: "Ana Apps" })
            .getByRole("table", { name: "Limits and usage" })
            .waitFor(),
      ),
    ).toEqual([]);
  });

  test(`the review themes of a period have no contrast violation in the ${theme} theme`, async ({
    page,
  }) => {
    expect(
      await contrastViolations(
        page,
        theme,
        "/apps/app-1/reviews?since=30d",
        (reviewsPage) =>
          reviewsPage.getByRole("list", { name: "Faded" }).waitFor(),
      ),
    ).toEqual([]);
  });

  for (const [name, path, cookies] of SIGNED_OUT_ROUTES) {
    signedOut(
      `${name} has no contrast violation in the ${theme} theme`,
      async ({ page, context }) => {
        await seedCookies(context, cookies);
        expect(await contrastViolations(page, theme, path)).toEqual([]);
      },
    );
  }
}
