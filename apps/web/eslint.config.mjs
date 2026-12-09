import pluginQuery from "@tanstack/eslint-plugin-query";
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const ENGINE_LOCALE = {
  selector: "Literal[value='en-XA']",
  message:
    "Name a locale through @asobeast/shared (DEVELOPMENT_LOCALES, RELEASED_LOCALES), so a new language stays a catalog change.",
};

const ENGINE_ZONE_WORDS = {
  selector: "Property[key.name='timeZoneName']",
  message:
    "Word a zone as its offset with formatMoment in lib/format.ts; engines name zones differently and React rejects the mismatch.",
};

const HOST_ZONE_DATES = {
  selector:
    "CallExpression[callee.property.name=/^(get(Hours|Minutes|Seconds|Date|Day|Month|FullYear|TimezoneOffset)|toLocale(Date|Time)String)$/]",
  message:
    "The server and the browser sit in different zones: read the UTC getters for a day and formatMoment with useViewerZone for a moment.",
};

const DATE_FORMATTER_MESSAGE =
  "Format dates in lib/format.ts, where the zone is a parameter and every formatter is cached.";

const DATE_FORMATTERS = [
  {
    selector:
      "NewExpression[callee.object.name='Intl'][callee.property.name='DateTimeFormat']",
    message: DATE_FORMATTER_MESSAGE,
  },
  {
    selector:
      "CallExpression[callee.object.name='Intl'][callee.property.name='DateTimeFormat']",
    message: DATE_FORMATTER_MESSAGE,
  },
];

const GOOGLE_FONTS = {
  group: ["next/font/google", "next/font/google/*"],
  message:
    "Self host fonts from an @fontsource package so the build never fetches Google Fonts (vercel/next.js#99114).",
};

const ZONE_LIBRARY = {
  group: ["@date-fns/tz", "@date-fns/tz/*"],
  message:
    "Read a zone's offset only in lib/format.ts, which bounds the library's per zone cache; format a moment with formatMoment.",
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  ...pluginQuery.configs["flat/recommended"],
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "coverage/**",
    "next-env.d.ts",
    "messages/**/*.d.json.ts",
  ]),
  {
    rules: {
      "max-lines": [
        "warn",
        { max: 400, skipBlankLines: true, skipComments: true },
      ],
      "max-lines-per-function": [
        "warn",
        { max: 150, skipBlankLines: true, skipComments: true },
      ],
      complexity: ["warn", 15],
      "max-params": ["warn", 4],
      "no-restricted-syntax": [
        "error",
        ENGINE_LOCALE,
        ENGINE_ZONE_WORDS,
        HOST_ZONE_DATES,
        ...DATE_FORMATTERS,
      ],
      "no-restricted-imports": [
        "error",
        { patterns: [GOOGLE_FONTS, ZONE_LIBRARY] },
      ],
    },
  },
  {
    files: ["src/lib/format.ts", "src/lib/viewer-zone.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ENGINE_LOCALE,
        ENGINE_ZONE_WORDS,
        HOST_ZONE_DATES,
      ],
    },
  },
  {
    files: ["src/lib/format.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [GOOGLE_FONTS] }],
    },
  },
  {
    files: ["src/**/*.test.{ts,tsx}", "e2e/**"],
    rules: { "no-restricted-syntax": "off" },
  },
  {
    files: ["src/components/ui/**", "e2e/**"],
    rules: {
      "max-lines": "off",
      "max-lines-per-function": "off",
      complexity: "off",
    },
  },
]);

export default eslintConfig;
