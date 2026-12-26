import { readFile, writeFile } from "node:fs/promises";
import { basename } from "node:path";
import { parseArgs } from "node:util";

const { APP_STORE_STOREFRONTS, GOOGLE_PLAY_STOREFRONTS } = await import(
  new URL("../dist/index.mjs", import.meta.url)
).catch(() => {
  console.error("run pnpm --filter @asobeast/shared build first");
  process.exit(1);
});

const OUTPUT = new URL(
  "../src/storefronts/market-size-data.ts",
  import.meta.url,
);

const STOREFRONTS = {
  APP_STORE: APP_STORE_STOREFRONTS,
  GOOGLE_PLAY: GOOGLE_PLAY_STOREFRONTS,
};

const ABSENT = { APP_STORE: [], GOOGLE_PLAY: ["cn"] };

const ALIASES = {
  bn: "Brunei Darussalam",
  bq: "Bonaire Sint Eustatius and Saba",
  cd: "Congo The Democratic Republic of",
  cg: "Congo",
  cz: "Czech Republic",
  fk: "Falkland Islands (Malvinas)",
  fm: "Micronesia Federated States of",
  hk: "Hong Kong",
  ir: "Iran Islamic Republic of",
  kr: "Korea Republic of",
  la: "Lao People's Democratic Republic",
  md: "Moldova Republic of",
  mk: "Macedonia",
  mm: "Myanmar",
  mo: "Macao",
  pn: "Pitcairn",
  ps: "Palestinian Territory",
  ru: "Russian Federation",
  sz: "Swaziland",
  tr: "Turkey",
  tz: "Tanzania United Republic of",
  va: "Holy See (Vatican City State)",
  vc: "Saint Vincent and the Grenadines",
  vg: "Virgin Islands British",
};

const SHARE_FILE = /^(\d{4})-(\d{2})\.csv$/;

const { values } = parseArgs({
  options: {
    option: { type: "string" },
    population: { type: "string" },
    internet: { type: "string" },
    share: { type: "string", multiple: true },
    retrieved: { type: "string" },
  },
});

const required = (name) => {
  if (!values[name]?.length) throw new Error(`--${name} is required`);
  return values[name];
};

const latestByCode = async (path) => {
  const [{ pages }, rows] = JSON.parse(await readFile(path, "utf8"));
  if (pages !== 1) throw new Error(`${path} holds one page of ${pages}`);
  const newest = new Map();
  for (const row of rows.filter(({ value }) => value !== null)) {
    const code = row.country.id.toLowerCase();
    if (!newest.has(code) || row.date > newest.get(code).date) {
      newest.set(code, row);
    }
  }
  return new Map([...newest].map(([code, { value }]) => [code, value]));
};

const onlinePeople = async () => {
  const population = await latestByCode(required("population"));
  const internet = await latestByCode(required("internet"));
  return (code) => (population.get(code) ?? 0) * (internet.get(code) ?? 0);
};

const normalized = (name) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\bst\.? /g, "saint ")
    .replace(/[^a-z]/g, "");

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });

const columnName = (code) =>
  normalized(ALIASES[code] ?? regionNames.of(code.toUpperCase()));

const monthShares = async (path) => {
  const [header, ...rows] = (await readFile(path, "utf8"))
    .trim()
    .split(/\r?\n/)
    .map((line) => line.split(",").map((cell) => cell.replace(/^"|"$/g, "")));
  const uneven = rows.find((row) => row.length !== header.length);
  if (uneven) throw new Error(`the row ${uneven[0]} does not fit the header`);
  const columns = new Map(
    header.map((name, index) => [normalized(name), index]),
  );
  const byName = new Map(rows.map((row) => [row[0], row]));
  return (platform, code) => {
    const cell = byName.get(platform)[columns.get(columnName(code))];
    if (cell === undefined || cell === "") return null;
    if (!Number.isFinite(Number(cell))) {
      throw new Error(`${path} holds ${cell} as a share of ${platform}`);
    }
    return Number(cell);
  };
};

const monthOf = (path) => {
  const match = SHARE_FILE.exec(basename(path));
  if (!match) throw new Error(`${path} is not named YYYY-MM.csv`);
  return { year: Number(match[1]), month: Number(match[2]) };
};

const monthsBetween = (from, to) =>
  (to.year - from.year) * 12 + to.month - from.month + 1;

const sharePeriod = (paths) => {
  const names = paths.map((path) => basename(path, ".csv")).sort();
  const [from, to] = [names.at(0), names.at(-1)];
  const span = monthsBetween(monthOf(`${from}.csv`), monthOf(`${to}.csv`));
  if (new Set(names).size !== paths.length || span !== paths.length) {
    throw new Error(`the share files leave out a month of ${from} to ${to}`);
  }
  return { from, to };
};

const mean = (figures) =>
  figures.reduce((total, figure) => total + figure, 0) / figures.length;

const meanShares = async (paths) => {
  const months = await Promise.all(paths.map(monthShares));
  return (platform, code) => {
    const reported = months
      .map((share) => share(platform, code))
      .filter((share) => share !== null);
    return reported.length === 0 ? 0 : mean(reported);
  };
};

const againstUnitedStates = (store, reach) => {
  const base = reach("us");
  if (!base) throw new Error(`no ${store} figure for the United States`);
  return Object.fromEntries(
    STOREFRONTS[store]
      .filter((code) => !ABSENT[store].includes(code) && reach(code) > 0)
      .map((code) => [code, Number((reach(code) / base).toPrecision(2))]),
  );
};

const builders = {
  A: async () => {
    const paths = required("share");
    const people = await onlinePeople();
    const share = await meanShares(paths);
    return {
      mobileSharePeriod: sharePeriod(paths),
      factors: {
        APP_STORE: againstUnitedStates(
          "APP_STORE",
          (code) => people(code) * share("iOS", code),
        ),
        GOOGLE_PLAY: againstUnitedStates(
          "GOOGLE_PLAY",
          (code) => people(code) * share("Android", code),
        ),
      },
    };
  },
  C: async () => ({
    mobileSharePeriod: null,
    factors: { APP_STORE: { us: 1 }, GOOGLE_PLAY: { us: 1 } },
  }),
};

const option = required("option");
if (!Object.hasOwn(builders, option)) throw new Error("--option is A or C");

const { mobileSharePeriod, factors } = await builders[option]();
const data = {
  captured: {
    option,
    mobileSharePeriod,
    retrievedOn: required("retrieved"),
  },
  factors,
};

await writeFile(
  OUTPUT,
  `export const MARKET_SIZE_DATA = ${JSON.stringify(data, null, 2)};\n`,
);

for (const [store, table] of Object.entries(factors)) {
  const without = STOREFRONTS[store].filter((code) => !(code in table));
  const sorted = Object.entries(table).sort(([, a], [, b]) => b - a);
  const listed = (entries) =>
    entries.map(([code, factor]) => `${code} ${factor}`).join(", ");
  console.log(`${store}: ${sorted.length} factors`);
  console.log(`  largest: ${listed(sorted.slice(0, 5))}`);
  console.log(`  smallest: ${listed(sorted.slice(-5))}`);
  console.log(`  none for: ${without.join(" ")}`);
}
