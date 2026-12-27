import { randomUUID } from "node:crypto";
import { hydrated } from "./hydrated.mts";
import { expect, test } from "./session.mts";

test.describe("admin AI provider settings", () => {
  test("saves settings, masks the key, clears it on base URL change, and tests connection", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: "e2e_ai_session",
        value: randomUUID(),
        url: "http://localhost:3000",
      },
    ]);

    await page.goto("/admin/ai");
    await expect(
      page.getByRole("heading", { level: 2, name: "AI provider" }),
    ).toBeVisible();
    await expect(page.getByText("Not set")).toBeVisible();

    await page.getByLabel("API key").fill("sk-ui-secret");
    await page.getByLabel("Base URL").fill("https://api.openai.com/v1");
    await page.getByLabel("Model").fill("gpt-4o-mini");
    await page.getByRole("button", { name: "Save settings" }).click();

    await expect(page.getByText("AI settings saved.")).toBeVisible();
    await expect(page.getByText("Key saved")).toBeVisible();
    await expect(page.getByLabel("API key")).toHaveValue("");

    await page.getByRole("button", { name: "Test connection" }).click();
    await expect(page.getByText("Connection succeeded")).toBeVisible();
    await expect(
      page.getByText("Answered by OpenAI using gpt-4o-mini."),
    ).toBeVisible();

    await page
      .getByLabel("Base URL")
      .fill("http://host.docker.internal:11434/v1");
    await expect(
      page.getByText(
        "Changing the base URL clears the stored API key unless you enter a new key above.",
      ),
    ).toBeVisible();
    await page.getByRole("button", { name: "Save settings" }).click();

    await expect(page.getByText("Not set")).toBeVisible();
    await expect(page.getByText("OpenAI-compatible")).toBeVisible();
  });

  test("confirms before clearing the stored API key", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: "e2e_ai_session",
        value: randomUUID(),
        url: "http://localhost:3000",
      },
    ]);

    await page.goto("/admin/ai");
    await page.getByLabel("API key").fill("sk-ui-secret");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Key saved")).toBeVisible();

    await page.getByRole("button", { name: "Clear key" }).click();
    const dialog = page.getByRole("alertdialog", {
      name: "Clear stored API key?",
    });
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Key saved")).toBeVisible();

    await page.getByRole("button", { name: "Clear key" }).click();
    await dialog.getByRole("button", { name: "Clear key" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("Stored API key cleared.")).toBeVisible();
    await expect(page.getByText("Not set")).toBeVisible();
  });

  test("keeps untouched base URL synced when saving only the model", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: "e2e_ai_session",
        value: randomUUID(),
        url: "http://localhost:3000",
      },
    ]);

    await page.request.put("/api/backend/admin/ai", {
      data: {
        baseUrl: "https://api.openai.com/v1",
        apiKey: "sk-initial",
        model: "gpt-4o-mini",
      },
    });

    await page.goto("/admin/ai");
    await expect(await hydrated(page.getByLabel("Base URL"))).toHaveValue(
      "https://api.openai.com/v1",
    );

    const otherTabPut = await page.request.put("/api/backend/admin/ai", {
      data: {
        baseUrl: "http://localhost:11434/v1",
        apiKey: "sk-other-tab",
      },
    });
    expect(otherTabPut.ok()).toBe(true);

    const refetch = page.waitForResponse(
      (response) =>
        response.request().method() === "GET" &&
        /\/api\/backend\/admin\/ai$/.test(response.url()),
    );
    await page.evaluate(() => {
      window.dispatchEvent(new Event("visibilitychange"));
    });
    await refetch;

    await expect(page.getByLabel("Base URL")).toHaveValue(
      "http://localhost:11434/v1",
    );

    const putPromise = page.waitForRequest(
      (request) =>
        request.method() === "PUT" &&
        /\/api\/backend\/admin\/ai$/.test(request.url()),
    );
    await page.getByLabel("Model").fill("llama3.2");
    await page.getByRole("button", { name: "Save settings" }).click();
    const sent = await putPromise;
    expect(sent.postDataJSON()).toEqual({ model: "llama3.2" });
    await expect(page.getByText("Key saved")).toBeVisible();
  });

  test("locks all three fields when an env override is active", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      { name: "e2e_ai_env_locked", value: "1", url: "http://localhost:3000" },
    ]);

    await page.goto("/admin/ai");
    await expect(
      page.getByText("Locked by environment variables"),
    ).toBeVisible();
    await expect(page.getByLabel("API key")).toBeDisabled();
    await expect(page.getByLabel("Base URL")).toBeDisabled();
    await expect(page.getByLabel("Model")).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Save settings" }),
    ).toBeDisabled();
  });

  test("disables saving when encryption key is missing", async ({
    page,
    context,
  }) => {
    await context.addCookies([
      {
        name: "e2e_ai_no_encryption",
        value: "1",
        url: "http://localhost:3000",
      },
    ]);

    await page.goto("/admin/ai");
    await expect(page.getByText("Encryption key required")).toBeVisible();
    await expect(page.getByLabel("API key")).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Save settings" }),
    ).toBeDisabled();
  });
});
