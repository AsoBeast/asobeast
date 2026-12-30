import { SUBTITLE_UNREAD_DETAIL } from "./audit-fixtures.mts";
import { APP_1_DETAIL } from "./fixtures.mts";
import {
  METADATA_AUDIT_COOKIE,
  SUBTITLE_UNREAD_VARIANT,
} from "./metadata-fixtures.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const APP = `/apps/${APP_1_DETAIL.id}`;

test.beforeEach(({ context }) =>
  seedCookies(context, { [METADATA_AUDIT_COOKIE]: SUBTITLE_UNREAD_VARIANT }),
);

test("the audit says the subtitle was not read and advises nothing on it", async ({
  page,
}) => {
  await page.goto(`${APP}/audit`);
  const factor = page.getByRole("article", { name: "Subtitle", exact: true });

  await expect(factor).toContainText(SUBTITLE_UNREAD_DETAIL);
  await expect(page.getByText("Waiting for input")).toHaveCount(0);
  await expect(page.getByText("Add a subtitle")).toHaveCount(0);
});

test("the report neither blames nor counts the subtitle", async ({ page }) => {
  await page.goto(`${APP}/report`);
  const summary = page.getByRole("region", { name: "Summary", exact: true });
  const field = page
    .getByRole("list", { name: "Characters used and problems" })
    .getByRole("listitem")
    .filter({ hasText: "Subtitle" });

  await expect(field).toContainText("Not read");
  await expect(field).not.toContainText("0/30");
  await expect(
    summary.getByRole("list", { name: "What to do first" }),
  ).toBeVisible();
  await expect(summary).not.toContainText("subtitle", { ignoreCase: true });
});

test("the metadata page counts the subtitle only once text is typed", async ({
  page,
}) => {
  await page.goto(`${APP}/metadata`);
  const subtitle = page.getByRole("textbox", { name: "Subtitle", exact: true });

  await expect(subtitle).toHaveAccessibleDescription("Not read");
  await subtitle.fill("Calm");
  await expect(subtitle).toHaveAccessibleDescription("4/30");
});

test("the metadata page counts no keyword against the subtitle", async ({
  page,
}) => {
  await page.goto(`${APP}/metadata`);
  const byField = page.getByRole("region", { name: "Coverage by field" });

  await expect(
    byField.getByText("Subtitle", { exact: true }).locator(".."),
  ).toHaveText("SubtitleNot read");
});

test("the overview counts no keyword against the subtitle", async ({
  page,
}) => {
  await page.goto(APP);
  const card = page
    .locator("[data-slot=card]")
    .filter({ hasText: "Metadata coverage" });

  await expect(
    card.getByText("Subtitle", { exact: true }).locator(".."),
  ).toHaveText("SubtitleNot read");
  await expect(card).toContainText(
    "The subtitle was not read, so what your metadata misses is not known yet.",
  );
});
