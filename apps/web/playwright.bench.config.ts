import { defineConfig, devices } from "@playwright/test";
import {
  PROXY_TIMEOUT_MS,
  STATEMENT_TIMEOUT_MS,
} from "./e2e-bench/deadlines.mts";
import { BENCH_API_URL, BENCH_WEB_PORT } from "./e2e-bench/personas.mts";

const BENCH_REFUSAL =
  "The benchmark writes large datasets, so DATABASE_URL must name a database ending in _bench.";

const BENCH_DATABASE_URL_DEFAULT =
  "postgresql://asobeast:asobeast@localhost:5434/asobeast_bench";

function benchDatabaseName(url: string): string {
  const [name, ...rest] = URL.parse(url)?.pathname.slice(1).split("/") ?? [];
  return rest.length === 0 ? (name ?? "") : "";
}

function benchDatabaseUrl(): string {
  const url = process.env.DATABASE_URL ?? BENCH_DATABASE_URL_DEFAULT;
  if (url.includes("#") || !benchDatabaseName(url).endsWith("_bench")) {
    throw new Error(BENCH_REFUSAL);
  }
  return url;
}

const databaseUrl = benchDatabaseUrl();
process.env.DATABASE_URL = databaseUrl;
const webOrigin = `http://127.0.0.1:${BENCH_WEB_PORT}`;

export default defineConfig({
  testDir: "./e2e-bench",
  testMatch: "**/*.bench.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 180_000,
  reporter: [["list"], ["json", { outputFile: "bench-results/report.json" }]],
  globalSetup: "./e2e-bench/global-setup.ts",
  use: {
    baseURL: webOrigin,
    timezoneId: "UTC",
    trace: "retain-on-failure",
  },
  projects: [{ name: "bench", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter api run bench:serve",
      url: `${BENCH_API_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        DATABASE_URL: databaseUrl,
        REQUEST_STATEMENT_TIMEOUT_MS: String(STATEMENT_TIMEOUT_MS),
      },
    },
    {
      command: "pnpm build && pnpm start:standalone",
      url: `${webOrigin}/login`,
      reuseExistingServer: false,
      timeout: 300_000,
      env: {
        HOSTNAME: "127.0.0.1",
        PORT: String(BENCH_WEB_PORT),
        API_INTERNAL_URL: BENCH_API_URL,
        API_PROXY_TIMEOUT_MS: String(PROXY_TIMEOUT_MS),
        SENTRY_DSN: "",
      },
    },
  ],
});
