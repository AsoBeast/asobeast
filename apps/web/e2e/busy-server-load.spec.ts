import { randomUUID } from "node:crypto";
import { busyEnvelope } from "./busy-answer.mts";
import { BUSY_ONCE_COOKIE } from "./fixtures.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";

const KEYWORD_PATH = /\/api\/backend\/apps\/app-1\/keywords\/[^/]+$/;

for (const { page: path, read, shows } of [
  { page: "/", read: "/portfolio", shows: "Dashboard" },
  {
    page: "/apps/app-1/rankings",
    read: "/apps/app-1/keywords",
    shows: "Keyword positions",
  },
  { page: "/apps/app-1/audit", read: "/apps/app-1/audit", shows: "Score" },
  {
    page: "/apps/app-1/metadata",
    read: "/apps/app-1/metadata/audit",
    shows: "Title",
  },
]) {
  test(`${path} loads although the server was busy at first`, async ({
    page,
    context,
  }) => {
    await seedCookies(context, {
      [BUSY_ONCE_COOKIE]: `${randomUUID()}:${read}`,
    });

    await page.goto(path);

    await expect(
      page.getByRole("main").getByText(shows, { exact: false }).first(),
    ).toBeVisible();
    await expect(page.getByText("This could not be loaded")).toHaveCount(0);
    await expect(page.getByText("No metadata audit yet")).toHaveCount(0);
  });
}

test("an edited keyword is saved once the server is free again", async ({
  page,
}) => {
  const answers: number[] = [];
  await page.route(KEYWORD_PATH, async (route) => {
    if (route.request().method() !== "PATCH") return route.fallback();
    if (answers.push(answers.length) > 1) return route.fallback();
    await route.fulfill({
      status: 503,
      json: busyEnvelope("/apps/app-1/keywords/kw-1"),
    });
  });
  await page.goto("/apps/app-1/keywords");
  await page
    .getByRole("button", { name: /^Keyword actions for / })
    .first()
    .click();
  await page.getByRole("menuitem", { name: "Edit tags and note" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Note").fill("Ask again");
  await dialog.getByRole("button", { name: "Save" }).click();

  await expect(dialog).toBeHidden();
  expect(answers).toHaveLength(2);
  await expect(page.getByText(/^Could not update/)).toHaveCount(0);
});
