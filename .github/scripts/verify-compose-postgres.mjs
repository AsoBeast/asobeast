#!/usr/bin/env node
import { composeConfig, PUBLISHED_COMPOSITIONS } from "./compose-config.mjs";

const SETTINGS = [
  {
    variable: "POSTGRES_SHARED_BUFFERS",
    setting: "shared_buffers",
    shipped: "96MB",
    chosen: "1GB",
  },
  {
    variable: "POSTGRES_EFFECTIVE_CACHE_SIZE",
    setting: "effective_cache_size",
    shipped: "4GB",
    chosen: "2GB",
  },
  {
    variable: "POSTGRES_WORK_MEM",
    setting: "work_mem",
    shipped: "4MB",
    chosen: "16MB",
  },
  {
    variable: "POSTGRES_MAINTENANCE_WORK_MEM",
    setting: "maintenance_work_mem",
    shipped: "32MB",
    chosen: "256MB",
  },
  {
    variable: "POSTGRES_SLOW_QUERY_MS",
    setting: "log_min_duration_statement",
    shipped: "2000",
    chosen: "500",
  },
];
const MEMORY_LIMIT = {
  variable: "POSTGRES_MEMORY_LIMIT",
  shippedBytes: "536870912",
  chosen: "3G",
  chosenBytes: "3221225472",
};
const ALWAYS = {
  hash_mem_multiplier: "1",
  autovacuum_max_workers: "2",
  max_parallel_workers_per_gather: "0",
  max_parallel_maintenance_workers: "0",
  shared_preload_libraries: "pg_stat_statements",
  log_parameter_max_length: "0",
  log_lock_waits: "on",
  log_autovacuum_min_duration: "10s",
  autovacuum_analyze_scale_factor: "0.02",
  autovacuum_vacuum_insert_scale_factor: "0.05",
};

const variables = [...SETTINGS, MEMORY_LIMIT].map(({ variable }) => variable);
const unsetEnv = Object.fromEntries(variables.map((name) => [name, ""]));
const chosenEnv = Object.fromEntries([
  ...SETTINGS.map(({ variable, chosen }) => [variable, chosen]),
  [MEMORY_LIMIT.variable, MEMORY_LIMIT.chosen],
]);

function settingsOf(command) {
  const args = Array.isArray(command) ? command : [];
  return Object.fromEntries(
    args
      .filter((arg, index) => args[index - 1] === "-c")
      .map((arg) => {
        const at = arg.indexOf("=");
        return [arg.slice(0, at), arg.slice(at + 1)];
      }),
  );
}

function expectedSettings(pick) {
  return {
    ...Object.fromEntries(
      SETTINGS.map((entry) => [entry.setting, pick(entry)]),
    ),
    ...ALWAYS,
  };
}

function mismatches(label, postgres, expected, limit) {
  const actual = settingsOf(postgres?.command);
  const memory = postgres?.deploy?.resources?.limits?.memory;
  return [
    ...Object.entries(expected)
      .filter(([setting, value]) => actual[setting] !== value)
      .map(
        ([setting, value]) =>
          `${label}: ${setting} is ${actual[setting] ?? "unset"}, expected ${value}`,
      ),
    ...Object.keys(actual)
      .filter((setting) => !(setting in expected))
      .map((setting) => `${label}: ${setting} is set but not expected`),
    ...(memory === limit
      ? []
      : [`${label}: memory limit is ${memory ?? "unset"}, expected ${limit}`]),
  ];
}

const failures = PUBLISHED_COMPOSITIONS.flatMap((files) => {
  const label = files.join(" + ");
  return [
    ...mismatches(
      `${label} by default`,
      composeConfig(files, unsetEnv).services.postgres,
      expectedSettings(({ shipped }) => shipped),
      MEMORY_LIMIT.shippedBytes,
    ),
    ...mismatches(
      `${label} with the variables set`,
      composeConfig(files, chosenEnv).services.postgres,
      expectedSettings(({ chosen }) => chosen),
      MEMORY_LIMIT.chosenBytes,
    ),
  ];
});

if (failures.length > 0) {
  console.error(failures.join("\n"));
  console.error("");
  console.error(
    "PostgreSQL settings follow the POSTGRES_* variables of the root .env, with",
  );
  console.error(
    "the shipped defaults when unset, plus the fixed flags. See docs/operations/capacity.mdx.",
  );
  process.exit(1);
}

console.log(
  `PostgreSQL settings follow the root .env in all ${PUBLISHED_COMPOSITIONS.length} published compositions.`,
);
