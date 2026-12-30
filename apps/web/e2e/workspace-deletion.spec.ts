import { DAY_BUDGET_SPENT_COOKIE } from "./fixtures.mts";
import { pressFromKeyboard } from "./held-request.mts";
import { seedCookies } from "./routes.mts";
import { expect, test } from "./session.mts";
import { seedViewer } from "./viewer.mts";

const scheduleDeletion = (requestedAt: string) => ({
  name: "workspace_deletion_requested",
  value: requestedAt,
  url: "http://localhost:3000",
});

test("a scheduled deletion is announced on every app page", async ({
  page,
}) => {
  await page.context().addCookies([scheduleDeletion(new Date().toISOString())]);

  for (const path of ["/", "/settings"]) {
    await page.goto(path);

    const banner = page.getByRole("main").getByRole("alert");
    await expect(banner).toContainText(
      "This workspace is scheduled for deletion",
    );
    await expect(
      banner.getByRole("link", { name: "Cancel deletion" }),
    ).toHaveAttribute("href", "/settings#workspace");
  }
});

test("the owner schedules deletion behind a typed confirmation and cancels it", async ({
  page,
}) => {
  await page.goto("/settings#workspace");

  const section = page.getByRole("region", { name: "Workspace" });
  await section.getByRole("button", { name: "Delete workspace" }).click();

  const dialog = page.getByRole("alertdialog");
  const confirm = dialog.getByRole("button", { name: "Delete workspace" });
  await dialog.getByLabel("Type DELETE to confirm").fill("delete");
  await expect(confirm).toBeDisabled();
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await confirm.click();

  const banner = page.getByRole("main").getByRole("alert");
  await expect(banner).toContainText(
    "This workspace is scheduled for deletion",
  );
  await expect(section).toContainText("It is erased on or after");

  await section.getByRole("button", { name: "Cancel deletion" }).click();

  await expect(banner).toBeHidden();
  await expect(
    section.getByRole("button", { name: "Delete workspace" }),
  ).toBeVisible();
});

test("the owner may say why they leave, and saying nothing sends no reason", async ({
  page,
}) => {
  await page.goto("/settings#workspace");
  const section = page.getByRole("region", { name: "Workspace" });
  const bodies: unknown[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "POST" &&
      request.url().endsWith("/account/deletion")
    ) {
      bodies.push(request.postDataJSON());
    }
  });

  await section.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("alertdialog");
  const reason = dialog.getByRole("combobox", {
    name: "Why are you leaving? Optional",
  });
  await expect(reason).toHaveText("Prefer not to say");
  await reason.click();
  await page.getByRole("option", { name: "Switched to another tool" }).click();
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Delete workspace" }).click();
  await expect(
    section.getByRole("button", { name: "Cancel deletion" }),
  ).toBeVisible();
  await section.getByRole("button", { name: "Cancel deletion" }).click();

  await section.getByRole("button", { name: "Delete workspace" }).click();
  await expect(reason).toHaveText("Prefer not to say");
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Delete workspace" }).click();
  await expect(
    section.getByRole("button", { name: "Cancel deletion" }),
  ).toBeVisible();

  expect(bodies).toEqual([
    { confirm: "DELETE", reason: "switched-tool" },
    { confirm: "DELETE" },
  ]);
  await section.getByRole("button", { name: "Cancel deletion" }).click();
});

test("a member sees a scheduled deletion without the controls", async ({
  page,
}) => {
  await page.context().addCookies([scheduleDeletion(new Date().toISOString())]);
  await page.route("**/api/backend/auth/me", async (route) => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      json: { ...(await response.json()), role: "member" },
    });
  });

  await page.goto("/settings#workspace");

  const section = page.getByRole("region", { name: "Workspace" });
  await expect(section).toContainText("It is erased on or after");
  await expect(section).toContainText(
    "Only the workspace owner can cancel this.",
  );
  await expect(section.getByRole("button")).toHaveCount(0);
});

test("the owner is never shown the member note while their account loads", async ({
  page,
}) => {
  let releaseMe: () => void = () => undefined;
  const meReleased = new Promise<void>((resolve) => {
    releaseMe = resolve;
  });
  await page.route("**/api/backend/auth/me", async (route) => {
    await meReleased;
    await route.fallback();
  });

  await page.goto("/settings#workspace");
  const section = page.getByRole("region", { name: "Workspace" });
  await expect(section).toBeVisible();

  await expect(section.getByText("Only the workspace owner")).toHaveCount(0);
  releaseMe();
  await expect(
    section.getByRole("button", { name: "Delete workspace" }),
  ).toBeVisible();
});

test("the operator is told why deleting this workspace is restricted", async ({
  page,
}) => {
  await page.goto("/settings#workspace");

  const section = page.getByRole("region", { name: "Workspace" });
  await expect(section).toContainText("holds the platform operator");
  await expect(section).toContainText("AsoBeast has no hand over yet");
  await expect(
    section.getByRole("button", { name: "Delete workspace" }),
  ).toBeVisible();
});

test("a customer who owns their own workspace sees no operator note", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await page.goto("/settings#workspace");

  const section = page.getByRole("region", { name: "Workspace" });
  await expect(
    section.getByRole("button", { name: "Delete workspace" }),
  ).toBeVisible();
  await expect(section.getByText("platform operator")).toHaveCount(0);
});

test("the operator reads the api refusal and nothing is scheduled", async ({
  page,
}) => {
  const refusal =
    "This workspace holds the platform operator, so it cannot be deleted while other accounts exist. Deleting it would leave the instance without an operator.";
  await page.route("**/api/backend/account/deletion", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    return route.fulfill({
      status: 409,
      json: {
        statusCode: 409,
        error: "Conflict",
        message: refusal,
        path: "/account/deletion",
        timestamp: new Date().toISOString(),
      },
    });
  });
  await page.goto("/settings#workspace");

  const section = page.getByRole("region", { name: "Workspace" });
  await section.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("alertdialog");
  await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
  await dialog.getByRole("button", { name: "Delete workspace" }).click();

  await expect(page.getByText(refusal)).toBeVisible();
  await dialog.getByRole("button", { name: "Keep workspace" }).click();
  await expect(section).not.toContainText("It is erased on or after");
});

test("an owner whose deletion read fails is told so, and Retry brings the card", async ({
  page,
  context,
}) => {
  await seedViewer(context, "customer");
  await seedCookies(context, { [DAY_BUDGET_SPENT_COOKIE]: "1" });
  await page.goto("/settings#workspace");

  const section = page.getByRole("region", { name: "Workspace" });
  const failure = section.getByRole("alert");
  const retry = section.getByRole("button", { name: "Retry" });
  const deleteWorkspace = section.getByRole("button", {
    name: "Delete workspace",
  });
  await expect(failure).toHaveText("Deletion status could not be loaded.");
  await expect(
    section.getByRole("heading", { name: "Delete workspace" }),
  ).toBeVisible();
  await expect(deleteWorkspace).toHaveCount(0);

  const refusedAgain = page.waitForResponse(
    (response) =>
      response.url().endsWith("/account/deletion") && response.status() === 429,
  );
  await pressFromKeyboard(retry);
  await refusedAgain;
  await expect(retry).not.toHaveAttribute("aria-disabled");
  await expect(failure).toBeVisible();
  await expect(retry).toBeFocused();

  await context.clearCookies({ name: DAY_BUDGET_SPENT_COOKIE });
  await page.keyboard.press("Enter");

  await expect(deleteWorkspace).toBeFocused();
  await expect(failure).toHaveCount(0);
});

test("a member whose deletion read fails sees no card and no error", async ({
  page,
  context,
}) => {
  await seedViewer(context, "member");
  await seedCookies(context, { [DAY_BUDGET_SPENT_COOKIE]: "1" });
  const refused = page.waitForResponse(
    (response) =>
      response.url().endsWith("/account/deletion") && response.status() === 429,
  );
  await page.goto("/settings#workspace");
  await refused;

  await expect(page.getByRole("region", { name: "Workspace" })).toBeEmpty();
});
