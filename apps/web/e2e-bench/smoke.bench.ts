import { expect, test } from "@playwright/test";
import {
  operatorAppName,
  personaState,
  readApiCounter,
  resetApiCounter,
} from "./personas.mts";

test.use({ storageState: personaState("operator") });

test("opens the app list as the operator against the seeded api", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByText(operatorAppName("APP_STORE")).first(),
  ).toBeVisible({ timeout: 60_000 });
});

test("counts api requests at the bench server, including server side ones", async ({
  page,
}) => {
  await resetApiCounter();
  await page.goto("/");
  await expect(
    page.getByText(operatorAppName("APP_STORE")).first(),
  ).toBeVisible({ timeout: 60_000 });
  expect((await readApiCounter()).requests).toBeGreaterThan(0);
});
