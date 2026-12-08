#!/usr/bin/env node
import { composeConfig, PUBLISHED_COMPOSITIONS } from "./compose-config.mjs";

const REQUIRED = [
  ["--maxmemory", null],
  ["--maxmemory-policy", "noeviction"],
  ["--appendonly", "yes"],
  ["--appendfsync", "everysec"],
];

function missingSettings(command) {
  const args = Array.isArray(command) ? command : [];
  return REQUIRED.filter(([flag, value]) => {
    const at = args.indexOf(flag);
    if (at === -1 || at + 1 >= args.length) return true;
    return value !== null && args[at + 1] !== value;
  }).map(([flag, value]) => (value === null ? flag : `${flag} ${value}`));
}

let failed = false;

for (const files of PUBLISHED_COMPOSITIONS) {
  const label = files.join(" + ");
  const { services } = composeConfig(files);
  const missing = missingSettings(services.redis?.command);

  if (missing.length > 0) {
    failed = true;
    console.error(`Redis in ${label} does not start with:`);
    for (const setting of missing) console.error(`  ${setting}`);
    continue;
  }

  console.log(
    `Redis in ${label} keeps its queue in an append file and never evicts it.`,
  );
}

if (failed) {
  console.error("");
  console.error(
    "BullMQ needs noeviction and an append only file to survive a crash.",
  );
  console.error("See docs/operations/capacity.mdx.");
  process.exit(1);
}
