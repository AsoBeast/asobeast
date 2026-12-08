import type { AppAuditResult, AuditAiRunResult } from "@asobeast/shared";
import type { Response } from "@playwright/test";
import { expect, test } from "./session.mts";
import { seedCookies } from "./routes.mts";
import { layoutBox } from "./layout-box.mts";

test("shows one score with its grade, measured share and potential", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");

  const hero = page.getByRole("region", { name: "ASO score" });
  await expect(
    hero.getByRole("img", {
      name: "ASO score 74 out of 100, grade B, Good, 82% measured",
    }),
  ).toBeVisible();
  await expect(hero.getByText("Reach 86 by finishing the plan")).toBeVisible();
  await expect(hero.getByText("82% of the rubric measured")).toBeVisible();
});

test("opens with the score, its move over the week and what the top fixes are worth", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");

  await expect(
    page
      .getByRole("main")
      .getByText(
        "Score 74, up 9 since last week. The top 3 fixes are worth +9.7 points.",
      ),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "ASO score" }).getByText("+9 7d"),
  ).toBeVisible();
});

test("says a falling score fell", async ({ page, context }) => {
  await seedCookies(context, { e2e_audit: "provisional" });
  await page.goto("/apps/app-1/audit");

  await expect(
    page.getByRole("main").getByText(/^Score 58, down 3 since last week\./),
  ).toBeVisible();
});

test("leaves the week out when no score is a week old", async ({ page }) => {
  await page.goto("/apps/app-gp/audit");

  await expect(
    page
      .getByRole("main")
      .getByText("Score 74. The top 2 fixes are worth +5.8 points."),
  ).toBeVisible();
  await expect(page.getByText("since last week")).toHaveCount(0);
});

test("counts the checks by result", async ({ page }) => {
  await page.goto("/apps/app-1/audit");

  await expect(page.getByText("7 of 12 pass")).toBeVisible();
  await expect(
    page.getByRole("img", {
      name: "Checks by result: 7 pass, 3 need work, 1 fail, 1 not scored",
    }),
  ).toBeVisible();
  await expect(page.getByText("12 checks across 10 factors")).toBeVisible();
});

test("opens the checks of a factor in its row and names the control with it", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");
  const title = page.getByRole("article", { name: "Title" });

  await title.getByRole("button", { name: "Show checks for Title" }).click();

  await expect(title.getByText(/^Worth 20 points of 110/)).toBeVisible();
  await expect(title.getByText("Primary keyword in title")).toBeVisible();
  await expect(
    title.getByRole("button", { name: "Hide checks for Title" }),
  ).toBeFocused();
});

test("keeps the range in the address and focus on its control", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");
  const range = page.getByRole("tablist", { name: "Date range" });

  await range.getByRole("tab", { name: "90d" }).click();

  await expect(page).toHaveURL(/[?&]range=90d/);
  await expect(range.getByRole("tab", { name: "90d" })).toBeFocused();
  await expect(
    page.getByRole("region", { name: "Score history" }),
  ).toBeVisible();
});

test("draws the score the plan leads to beside the history", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");

  await expect(
    page
      .getByRole("list", { name: "Score history key" })
      .getByText("Reachable 86"),
  ).toBeVisible();
});

test("never labels the history snapshot as the latest score", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");

  await expect(page.getByText("Latest ASO score")).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Score history" }),
  ).toBeVisible();
});

test("marks every rubric version change and keeps the labels inside the chart", async ({
  page,
}) => {
  await page.goto("/apps/app-gp/audit");

  const chart = page.getByRole("region", { name: "Score history" });
  await expect(chart.getByText("Rubric v2")).toBeVisible();
  const newest = chart.getByText("Rubric v3");
  await expect(newest).toBeVisible();

  const label = await layoutBox(newest);
  const bounds = await layoutBox(chart);
  expect(label.x).toBeGreaterThanOrEqual(bounds.x);
  expect(label.x + label.width).toBeLessThanOrEqual(bounds.x + bounds.width);
});

test("shows the score without scrolling on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/apps/app-1/audit");

  await expect(
    page.getByRole("img", { name: /^ASO score 74/ }),
  ).toBeInViewport();
});

test("labels a low confidence grade provisional", async ({ page, context }) => {
  await seedCookies(context, { e2e_audit: "provisional" });
  await page.goto("/apps/app-1/audit");

  await expect(page.getByText("Provisional · 55% measured")).toBeVisible();
});

test("names the date of the history snapshot it shows", async ({ page }) => {
  await page.goto("/apps/app-long/audit");

  await expect(page.getByText(/Last daily snapshot · /)).toBeVisible();
});

test("lists the top fixes and the plan with lifts and working tabs", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");

  const top = page.getByRole("region", { name: "Top fixes" });
  await expect(top.getByRole("listitem")).toHaveCount(3);
  await expect(top.getByText(/^\+\d+(\.\d)? points$/).first()).toBeVisible();

  const quickWins = page.getByRole("tab", { name: /^Quick wins/ });
  await quickWins.focus();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("tab", { name: /^High impact/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
});

test("says a bucket may grow while checks are unanswered, and never praises an empty one", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_audit: "provisional" });
  await page.goto("/apps/app-1/audit");

  await page.getByRole("tab", { name: /^High impact/ }).click();
  await expect(
    page.getByText(/checks are not scored, so this list may grow/),
  ).toBeVisible();
  await expect(page.getByText(/great work/i)).toHaveCount(0);
});

test("opens the place to make the change", async ({ page }) => {
  await page.goto("/apps/app-1/audit");

  await page
    .getByRole("tabpanel")
    .getByRole("link", { name: "Open the metadata workbench" })
    .first()
    .click();
  await expect(page).toHaveURL(/\/apps\/app-1\/metadata$/);
});

for (const width of [375, 1280]) {
  test(`aligns factor meters in a row at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/apps/app-1/audit");

    const lefts = await page
      .getByRole("region", { name: "Search visibility" })
      .locator('[data-slot="meter"]')
      .evaluateAll((nodes) =>
        nodes.map((node) => Math.round(node.getBoundingClientRect().left)),
      );

    expect(new Set(lefts).size).toBeLessThanOrEqual(width < 640 ? 1 : 3);
  });
}

test("links an unanswered check to what would answer it", async ({ page }) => {
  await page.goto("/apps/app-1/audit");

  const field = page.getByRole("article", { name: "Keyword field" });
  const link = field.getByRole("link", {
    name: "Paste your keyword field from App Store Connect",
  });
  await expect(link).toHaveAttribute(
    "href",
    "/apps/app-1/metadata#app-localizations",
  );

  await link.click();
  await expect(page).toHaveURL(/\/apps\/app-1\/metadata#app-localizations$/);
  await expect(
    page.getByRole("region", { name: "App Store localizations" }),
  ).toBeInViewport();
});

test("speaks plainly", async ({ page }) => {
  await page.goto("/apps/app-1/audit");

  await expect(page.locator("main")).not.toContainText(
    /weight \d+|heuristic|renormalize/,
  );
  await expect(page.locator("main")).not.toContainText(/pending/i);
});

test("shows a Google Play listing only Google Play concepts", async ({
  page,
}) => {
  await page.goto("/apps/app-gp/audit");

  await page
    .getByRole("button", { name: /Show checks/ })
    .first()
    .click();
  await expect(page.locator("main")).not.toContainText(
    /subtitle|keyword field|promotional text/i,
  );
  await expect(
    page.getByRole("article", { name: "Short description" }),
  ).toBeVisible();
});

test("says what the audit cannot see", async ({ page }) => {
  await page.goto("/apps/app-1/audit");

  await page.getByText("What this audit cannot see").click();
  await expect(page.getByText("Replies to reviews")).toBeVisible();
});

test("reports an audit that failed to load instead of hiding it", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_audit_fail: "1" });
  await page.goto("/apps/app-1/audit");

  await expect(page.getByText("Audit could not be loaded")).toBeVisible();
  await expect(
    page.getByText("Audit is not available for this app yet."),
  ).toHaveCount(0);
});

test("explains how to enable the analysis when no key is configured", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_unconfigured: "1" });
  await page.goto("/apps/app-1/audit");

  const panel = page.getByRole("region", { name: "AI creative analysis" });
  await expect(panel.getByText(/Add OPENAI_API_KEY/)).toBeVisible();
  await expect(
    panel.getByRole("link", { name: /AI features guide/ }),
  ).toHaveAttribute("href", "https://docs.asobeast.com/guides/ai-features");
  await expect(panel.getByRole("button")).toHaveCount(0);
});

test("says the icon and screenshots go to OpenAI before an analysis", async ({
  page,
}) => {
  await page.goto("/apps/app-gp/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });

  await expect(
    panel.getByText(
      "Sends the icon and screenshots to OpenAI with gpt-5.6-luna.",
    ),
  ).toBeVisible();
});

test("never names OpenAI when another provider is configured", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_provider: "compatible" });
  await page.goto("/apps/app-gp/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });

  await expect(
    panel.getByText(
      "Sends the icon and screenshots to gpt-5.6-luna on the AI provider this instance is configured with.",
    ),
  ).toBeVisible();
  await expect(panel.getByText(/OpenAI/)).toHaveCount(0);
});

test("queues an analysis, shows progress, then the new score", async ({
  page,
}) => {
  await page.goto("/apps/app-gp/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });

  await panel.getByRole("button", { name: "Analyze creative" }).click();

  await expect(panel.getByRole("status")).toContainText(
    "Analyzing your icon and",
  );
  await expect(page.getByText("Creative analysis finished")).toBeVisible({
    timeout: 10_000,
  });
  await expect(panel.getByText("Up to date")).toBeVisible();
});

test("reports one request time for the whole run", async ({ page }) => {
  await page.goto("/apps/app-gp/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });
  const runs: Promise<{ state: string; requestedAt: string | null } | null>[] =
    [];
  const record = (response: Response) => {
    const { pathname } = new URL(response.url());
    if (pathname === "/api/backend/apps/app-gp/audit/ai/runs") {
      runs.push(response.json() as Promise<AuditAiRunResult>);
    } else if (pathname === "/api/backend/apps/app-gp/audit") {
      runs.push(
        (response.json() as Promise<AppAuditResult>).then(
          (audit) => audit.ai.run ?? null,
        ),
      );
    }
  };
  page.on("response", record);

  await panel.getByRole("button", { name: "Analyze creative" }).click();
  await expect(page.getByText("Creative analysis finished")).toBeVisible({
    timeout: 10_000,
  });
  page.off("response", record);

  const lifecycle = (await Promise.all(runs)).filter((run) => run !== null);
  expect(lifecycle.map((run) => run.state)).toEqual(
    expect.arrayContaining(["queued", "running", "completed"]),
  );
  expect(new Set(lifecycle.map((run) => run.requestedAt)).size).toBe(1);
  expect(lifecycle[0].requestedAt).not.toBeNull();
});

test("keeps focus in place when a page opens on a running analysis", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_run: "queued" });
  await page.goto("/apps/app-1/audit");
  await page.waitForFunction(() => {
    const heading = document.getElementById("ai-analysis-heading");
    return (
      heading !== null &&
      Object.keys(heading).some((key) => key.startsWith("__reactFiber"))
    );
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve)),
      ),
  );

  expect(
    await page.evaluate(() => document.activeElement?.id ?? null),
  ).not.toBe("ai-analysis-heading");
});

test("shows a failed analysis and tries again", async ({ page, context }) => {
  await seedCookies(context, { e2e_ai_fail: "1" });
  await page.goto("/apps/app-gp/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });

  await panel.getByRole("button", { name: "Analyze creative" }).click();

  await expect(panel.getByRole("alert")).toContainText(
    "OpenAI rejected the API key. Check OPENAI_API_KEY.",
  );
  const request = page.waitForRequest(
    (req) => req.method() === "POST" && req.url().endsWith("/audit/ai/runs"),
  );
  await panel.getByRole("button", { name: "Try again" }).click();
  await request;
});

test("offers to analyze again when the creative changed", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_stale: "1" });
  await page.goto("/apps/app-1/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });

  await expect(panel.getByText("Outdated")).toBeVisible();
  await expect(
    panel.getByRole("button", { name: "Analyze again" }),
  ).toBeEnabled();
});

test("says where the icon and screenshots go before analyzing again", async ({
  page,
  context,
}) => {
  await seedCookies(context, {
    e2e_ai_stale: "1",
    e2e_ai_provider: "compatible",
  });
  await page.goto("/apps/app-1/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });

  await expect(
    panel.getByText(
      "Sends the icon and screenshots to the AI provider this instance is configured with.",
    ),
  ).toBeVisible();
  await expect(panel.getByText(/OpenAI/)).toHaveCount(0);
});

test("says where the icon and screenshots go before trying again", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_failed: "1" });
  await page.goto("/apps/app-gp/audit");
  const panel = page.getByRole("region", { name: "AI creative analysis" });

  await expect(panel.getByRole("button", { name: "Try again" })).toBeVisible();
  await expect(
    panel.getByText("Sends the icon and screenshots to OpenAI."),
  ).toBeVisible();
});

test("says an unchanged listing is already analyzed", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_reused: "1" });
  await page.goto("/apps/app-gp/audit");

  await page
    .getByRole("region", { name: "AI creative analysis" })
    .getByRole("button", { name: "Analyze creative" })
    .click();

  await expect(page.getByText("Already up to date")).toBeVisible();
});

test("sends one request for a double click", async ({ page }) => {
  await page.goto("/apps/app-gp/audit");
  const posts: string[] = [];
  page.on("request", (req) => {
    if (req.method() === "POST" && req.url().endsWith("/audit/ai/runs")) {
      posts.push(req.url());
    }
  });

  await page
    .getByRole("region", { name: "AI creative analysis" })
    .getByRole("button", { name: "Analyze creative" })
    .dblclick();
  await page.waitForLoadState("networkidle");

  expect(posts).toHaveLength(1);
});

test("shows what the analysis read on each screenshot", async ({ page }) => {
  await page.goto("/apps/app-1/audit");
  const strip = page.getByRole("list", { name: "Screenshots" });

  await expect(strip.getByRole("listitem")).toHaveCount(6);
  const first = strip.getByRole("listitem").first();
  await expect(first).toContainText("Guess any place");
  await expect(first).toContainText("Benefit");
  await expect(first.getByText("geo quiz")).toBeVisible();
});

test("labels observations of previous screenshots as outdated", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_ai_stale: "1" });
  await page.goto("/apps/app-1/audit");

  await expect(
    page.getByText("These observations describe your previous screenshots."),
  ).toBeVisible();
});

test("shows a placeholder when a screenshot cannot load", async ({ page }) => {
  await page.route("**/_next/image**", (route) => route.abort());
  await page.goto("/apps/app-1/audit");

  const strip = page.getByRole("list", { name: "Screenshots" });
  await strip.scrollIntoViewIfNeeded();
  await expect(strip.getByText("Image unavailable").first()).toBeVisible();
  await expect(
    strip.getByRole("img", {
      name: /^Screenshot 1: .+, image unavailable$/,
    }),
  ).toBeVisible();
});

test("compares the listing with its competitors in words and numbers", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");
  const table = page.getByRole("table", {
    name: "How your listing compares with 3 competitors",
  });

  await expect(table.getByRole("row", { name: /Ratings/ })).toContainText(
    "Behind",
  );
  await expect(
    table.getByRole("row", { name: /Days since update/ }),
  ).toContainText("Ahead");
});

test("writes the competitor comparison numbers like the rest of the app", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");
  const table = page.getByRole("table", {
    name: "How your listing compares with 3 competitors",
  });

  const rating = table
    .getByRole("row", { name: /^Average rating/ })
    .getByRole("cell");
  await expect(rating.nth(1)).toContainText("4.7");
  await expect(rating.nth(1)).not.toContainText("4.68");
  await expect(rating.nth(2)).toHaveText("4.7");
  await expect(rating.nth(3)).toHaveText("4.8");

  const count = table.getByRole("row", { name: /^Ratings/ }).getByRole("cell");
  await expect(count.nth(1)).toContainText("30,853");
  await expect(count.nth(2)).toHaveText("328,427");
  await expect(count.nth(3)).toHaveText("350,099");
});

test("copies the competitor comparison with formatted numbers", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/apps/app-1/audit");

  await page.getByRole("button", { name: "Copy report" }).click();
  await expect(page.getByText("Report copied")).toBeVisible();

  const report = await page.evaluate(() => navigator.clipboard.readText());
  expect(report).toContain("| Average rating | 4.7 | 4.7 | 4.8 | Ahead |");
  expect(report).toContain("| Ratings | 30,853 | 328,427 | 350,099 | Behind |");
});

test("invites adding competitors when there are none", async ({ page }) => {
  await page.goto("/apps/app-2/audit");

  await expect(
    page.getByRole("link", { name: "Add competitors" }),
  ).toHaveAttribute("href", "/apps/app-2/competitors");
});

test("copies the report", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/apps/app-1/audit");

  await page.getByRole("button", { name: "Copy report" }).click();

  await expect(page.getByText("Report copied")).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain(
    "# ASO audit:",
  );
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`paints the score ring in the ${colorScheme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/apps/app-1/audit");

    const stroke = await page
      .locator('[data-slot="score-ring"] circle')
      .last()
      .evaluate((node) => getComputedStyle(node).stroke);

    expect(stroke).not.toBe("none");
    expect(stroke).not.toContain("rgba(0, 0, 0, 0)");
  });
}

test("keeps the skeleton and the loaded hero the same height", async ({
  page,
  context,
}) => {
  await seedCookies(context, { e2e_audit_slow: "1" });
  await page.goto("/apps/app-1/audit", { waitUntil: "commit" });

  const skeleton = page.locator('[data-slot="score-ring-skeleton"]');
  await expect(skeleton).toBeVisible();
  const before = await layoutBox(skeleton);

  const ring = page.locator('[data-slot="score-ring"]').first();
  await expect(ring).toBeVisible();
  const after = await layoutBox(ring);

  expect(Math.abs(before.height - after.height)).toBeLessThanOrEqual(8);
});

test("answers featuring readiness beside the score", async ({ page }) => {
  await page.goto("/apps/app-1/audit");

  const readiness = page.getByRole("region", { name: "Featuring readiness" });
  await expect(readiness.getByText("7 of 9 pass")).toBeVisible();
  await expect(
    readiness.getByText("The store page shows 2 preview videos."),
  ).toBeVisible();
  await expect(
    readiness.getByText("The store page lists 1 in-app event."),
  ).toBeVisible();
  await expect(
    readiness.getByText("The next approved event starts in 9 days."),
  ).toBeVisible();
  await expect(
    readiness.getByText("Submitted 45 days before the publish window."),
  ).toBeVisible();
  await expect(
    readiness.getByText("Promotional text is set for 19 of 21 localizations."),
  ).toBeVisible();
  await expect(readiness.getByText("Not measured")).toHaveCount(1);
  await expect(
    readiness.getByRole("link", { name: "About in-app events" }),
  ).toBeVisible();
  await expect(
    readiness.getByRole("link", { name: "Offer an in-app event" }),
  ).toHaveAttribute(
    "href",
    "https://developer.apple.com/help/app-store-connect/offer-in-app-events/offer-in-app-events",
  );
  await expect(
    readiness.getByText("In 1 featured story · Editors' Choice badge"),
  ).toBeVisible();
  await expect(readiness.getByText("Page read Nov 14")).toBeVisible();
});

test("sends the readiness rows to where the audit scores them", async ({
  page,
}) => {
  await page.goto("/apps/app-1/audit");

  await page
    .getByRole("region", { name: "Featuring readiness" })
    .getByRole("link", {
      name: /Where the audit scores it\s*,\s*Average rating/,
    })
    .click();

  await expect(page).toHaveURL(/#factors-conversion$/);
  await expect(page.locator("#factors-conversion")).toBeInViewport();
});

test("hides featuring readiness on a Google Play app", async ({ page }) => {
  await page.goto("/apps/app-gp/audit");

  await expect(
    page.getByRole("region", { name: "Featuring readiness" }),
  ).toHaveCount(0);
});
