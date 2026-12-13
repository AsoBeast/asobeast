#!/usr/bin/env node
import { composeConfig, PUBLISHED_COMPOSITIONS } from "./compose-config.mjs";

const SETTINGS = [
  ["POSTGRES_SHARED_BUFFERS", "shared_buffers", "96MB", "1GB"],
  ["POSTGRES_EFFECTIVE_CACHE_SIZE", "effective_cache_size", "4GB", "2GB"],
  ["POSTGRES_WORK_MEM", "work_mem", "4MB", "16MB"],
  ["POSTGRES_MAINTENANCE_WORK_MEM", "maintenance_work_mem", "32MB", "256MB"],
  ["POSTGRES_SLOW_QUERY_MS", "log_min_duration_statement", "2000", "500"],
];
const LIMIT = ["POSTGRES_MEMORY_LIMIT", "536870912", "3G", "3221225472"];
const FIXED = [
  ["shared_preload_libraries", "pg_stat_statements"],
  ["log_parameter_max_length", "0"],
];

const unset = Object.fromEntries(
  [...SETTINGS.map(([name]) => name), LIMIT[0]].map((name) => [name, ""]),
);
const chosen = {
  ...Object.fromEntries(SETTINGS.map(([name, , , value]) => [name, value])),
  [LIMIT[0]]: LIMIT[2],
};

function settingsOf(command) {
  const args = Array.isArray(command) ? command : [];
  return Object.fromEntries(
    args
      .filter((arg, index) => args[index - 1] === "-c")
      .map((arg) => arg.split("=", 2)),
  );
}

function mismatches(label, postgres, expected, limit) {
  const actual = settingsOf(postgres?.command);
  const memory = postgres?.deploy?.resources?.limits?.memory;
  return [
    ...expected
      .filter(([setting, value]) => actual[setting] !== value)
      .map(
        ([setting, value]) =>
          `${label}: ${setting} is ${actual[setting] ?? "unset"}, expected ${value}`,
      ),
    ...(memory === limit
      ? []
      : [`${label}: memory limit is ${memory ?? "unset"}, expected ${limit}`]),
  ];
}

const failures = PUBLISHED_COMPOSITIONS.flatMap((files) => {
  const label = files.join(" + ");
  const defaults = composeConfig(files, unset).services.postgres;
  const overridden = composeConfig(files, chosen).services.postgres;
  return [
    ...mismatches(
      `${label} by default`,
      defaults,
      [...SETTINGS.map(([, setting, value]) => [setting, value]), ...FIXED],
      LIMIT[1],
    ),
    ...mismatches(
      `${label} with the variables set`,
      overridden,
      [...SETTINGS.map(([, setting, , value]) => [setting, value]), ...FIXED],
      LIMIT[3],
    ),
  ];
});

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error("");
  console.error(
    "PostgreSQL memory follows the POSTGRES_* variables of the root .env, with",
  );
  console.error(
    "the shipped defaults when unset. See docs/operations/capacity.mdx.",
  );
  process.exit(1);
}

console.log(
  `PostgreSQL memory follows the root .env in all ${PUBLISHED_COMPOSITIONS.length} published compositions.`,
);
