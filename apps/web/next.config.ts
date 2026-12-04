import { readdirSync } from "node:fs";
import { join } from "node:path";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";
import { withSentryConfig } from "@sentry/nextjs/config";
import { REQUEST_BODY_LIMIT_BYTES } from "@asobeast/shared";
import { version } from "./package.json";
import { RSC_VARY_HEADER } from "./src/lib/rsc-vary";

const SECURITY_HEADERS = [
  {
    key: "Strict-Transport-Security",
    value: "max-age=31536000; includeSubDomains",
  },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
];

const RSC_VARIANT_SOURCE = "/((?!_next/static|_next/image).*)";

const nextConfig: NextConfig = {
  output: "standalone",
  experimental: { proxyClientMaxBodySize: REQUEST_BODY_LIMIT_BYTES },
  env: { NEXT_PUBLIC_APP_VERSION: version },
  outputFileTracingRoot: join(__dirname, "../../"),
  outputFileTracingIncludes: {
    "**/*": [
      "../../node_modules/.pnpm/@swc+helpers@*/node_modules/@swc/helpers/esm/**",
    ],
  },
  headers: async () => [
    { source: "/:path*", headers: SECURITY_HEADERS },
    {
      source: RSC_VARIANT_SOURCE,
      headers: [{ key: "Vary", value: RSC_VARY_HEADER }],
    },
  ],
  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**.mzstatic.com",
      },
      {
        protocol: "https",
        hostname: "**.googleusercontent.com",
      },
    ],
  },
};

const ENGLISH_CATALOGS = "./messages/en";
const englishCatalogs = readdirSync(join(__dirname, ENGLISH_CATALOGS))
  .filter((file) => file.endsWith(".json"))
  .map((file) => `${ENGLISH_CATALOGS}/${file}`);

const withNextIntl = createNextIntlPlugin({
  requestConfig: "./src/i18n/request.ts",
  experimental: { createMessagesDeclaration: englishCatalogs },
});
const localizedConfig = withNextIntl(nextConfig);

const { SENTRY_AUTH_TOKEN, SENTRY_ORG, SENTRY_PROJECT } = process.env;

export default SENTRY_AUTH_TOKEN && SENTRY_ORG && SENTRY_PROJECT
  ? withSentryConfig(localizedConfig, {
      org: SENTRY_ORG,
      project: SENTRY_PROJECT,
      authToken: SENTRY_AUTH_TOKEN,
      sourcemaps: { deleteSourcemapsAfterUpload: true },
      silent: !process.env.CI,
      telemetry: false,
    })
  : localizedConfig;
