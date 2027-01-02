import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, devices } from "@playwright/test";
import { shiftNodeClock, startRunAtNoon } from "./e2e/run-clock.mts";

if (process.env.CI) startRunAtNoon();
shiftNodeClock();

const ON_RUN_CLOCK = `--import=${pathToFileURL(join(__dirname, "e2e", "shift-node-clock.mts")).href}`;

const BASELINE = process.env.CAPTURE_BASELINE ? [] : ["**/baseline.spec.ts"];
const WEBKIT_SPECS = [
  "**/engine-hydration.spec.ts",
  "**/chart-image-engine.spec.ts",
  "**/share-card-engine.spec.ts",
  "**/viewer-time-zone.spec.ts",
];
const ANY_ENGINE_SPECS = [
  "**/auth-form-ready.spec.ts",
  "**/keyword-tag-picker.spec.ts",
  "**/overview-product-pages.spec.ts",
  "**/report-print.spec.ts",
  "**/section-links.spec.ts",
  "**/unsaved-reply.spec.ts",
];
const ACTION_STATE_SPECS = [
  "actions",
  "actions-queue",
  "actions-sheet",
  "actions-double-click",
  "actions-states",
];

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  projects: [
    {
      name: "app",
      testIgnore: [
        ...BASELINE,
        ...WEBKIT_SPECS,
        ...ACTION_STATE_SPECS.map((name) => `**/${name}.spec.ts`),
      ],
    },
    {
      name: "webkit",
      testMatch: [...WEBKIT_SPECS, ...ANY_ENGINE_SPECS],
      use: { ...devices["Desktop Safari"] },
    },
    ...ACTION_STATE_SPECS.map((name, index) => ({
      name,
      testMatch: `**/${name}.spec.ts`,
      dependencies: ACTION_STATE_SPECS.slice(Math.max(0, index - 1), index),
    })),
  ],
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["html", { open: "never" }], ["github"]] : "list",
  use: {
    baseURL: "http://localhost:3000",
    trace: "on-first-retry",
    timezoneId: "UTC",
  },
  webServer: [
    {
      command: `node ${ON_RUN_CLOCK} e2e/mock-api.mts`,
      port: 4100,
      reuseExistingServer: !process.env.CI,
    },
    {
      command: "pnpm build && pnpm start:standalone",
      port: 3000,
      timeout: 180_000,
      reuseExistingServer: !process.env.CI,
      env: {
        HOSTNAME: "0.0.0.0",
        NODE_OPTIONS:
          `${process.env.NODE_OPTIONS ?? ""} ${ON_RUN_CLOCK}`.trim(),
        API_INTERNAL_URL: "http://localhost:4100",
        API_PROXY_TIMEOUT_MS: "2000",
        SENTRY_DSN: "",
        PSEUDO_LOCALE: "true",
      },
    },
  ],
});
