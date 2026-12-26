import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SHARED = new URL("../../packages/shared/dist/index.mjs", import.meta.url);

const {
  DAYS_PER_MONTH,
  ESTIMATES_CHECK_RULE,
  INSTALL_RATE,
  MARKET_SIZE,
  MARKET_SIZE_CAPTURED,
  STORES,
  RANGE_LOW_SHARE,
  SEARCH_CURVES,
  SEARCH_DOWNLOADS_MODEL,
  TAP_THROUGH_TOP,
  estimatedDownloads,
  formatDownloadRange,
  tapThrough,
} = await import(SHARED).catch(() => {
  console.error(
    "@asobeast/shared is not built, run pnpm --filter @asobeast/shared build first",
  );
  process.exit(1);
});

const CHECK = process.argv.includes("--check");
const OUTPUT = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "concepts",
  "download-estimates.mdx",
);

const CHECKS = { APP_STORE: "notChecked", GOOGLE_PLAY: "notChecked" };

const CHECK_WORDS = {
  passed: "Passed the rule below.",
  bounded:
    "Bounded only. No month showed the low ends adding up to more than the search downloads the store reported. This can catch an estimate that is too high and never one that is too low.",
  failed: "Failed the rule below.",
  notChecked:
    "Not checked. There was not enough measured data, so treat these figures as the published method and nothing more.",
  off: "Switched off. It did not pass the check, so this store has no estimate.",
};

const STORE_NAMES = { APP_STORE: "App Store", GOOGLE_PLAY: "Google Play" };

const resultOf = (store) =>
  Object.keys(MARKET_SIZE[store]).length === 0 ? "off" : CHECKS[store];

const percent = (share) => `${Number((share * 100).toPrecision(2))}%`;
const count = (value) => value.toLocaleString("en");
const factor = (value) =>
  value.toLocaleString("en", { maximumSignificantDigits: 2 });

const table = (head, rows) =>
  [
    `| ${head.join(" | ")} |`,
    `| ${head.map(() => "---").join(" | ")} |`,
    ...rows.map((row) => `| ${row.join(" | ")} |`),
  ].join("\n");

const anchors = (store) => new Map(SEARCH_CURVES[store]);

const curveTable = () =>
  table(
    [
      "Popularity",
      ...STORES.map((store) => `${STORE_NAMES[store]} searches a day`),
    ],
    [...new Set(STORES.flatMap((store) => [...anchors(store).keys()]))]
      .sort((a, b) => a - b)
      .map((volume) => [
        volume,
        ...STORES.map((store) =>
          anchors(store).has(volume) ? count(anchors(store).get(volume)) : "",
        ),
      ]),
  );

const checkRule = () => {
  const { firstMonth, minCheckedDaysShare, GOOGLE_PLAY, APP_STORE } =
    ESTIMATES_CHECK_RULE;
  return `For both stores:

- Only complete months from ${firstMonth} on are compared.
- A month counts for a phrase only when its position was checked on at least ${percent(minCheckedDaysShare)} of its days. A day the app was not found adds nothing, and neither does a day without a check.
- Each keyword's current popularity is used for every month.
- An app that is tracked more than once counts once.

On Google Play, the store names search terms and their installs month by month. Estimates summed over each day's position are compared with them, for generic phrases.

- Only apps with at least ${percent(GOOGLE_PLAY.minTrackedInstallShare)} of their installs in the storefronts they track are compared.
- A phrase ranked in the first ${GOOGLE_PLAY.wellRankedPosition} that the store did not name is counted apart, as neither inside nor outside the range.
- So is a phrase the store named while the estimate was zero, because the app was not found or the keyword's popularity is 0.

A store passes with at least ${GOOGLE_PLAY.minPairs} app and phrase pairs from at least ${GOOGLE_PLAY.minApps} apps, at least ${percent(GOOGLE_PLAY.minInsideShare)} of them inside the range, a median of measured over the middle of the range between ${GOOGLE_PLAY.minMedianRatio} and ${GOOGLE_PLAY.maxMedianRatio}, and a rank correlation of at least ${GOOGLE_PLAY.minRankCorrelation}.

On the App Store, Apple reports no installs per phrase. The low ends of an app's tracked keywords, added up, must not exceed the search downloads reported for the same month and storefronts. A month counts when the store reported at least ${percent(minCheckedDaysShare)} of its days. It takes at least ${APP_STORE.minApps} apps and ${APP_STORE.minAppMonths} app months in all, and one month over fails the store.`;
};

const tapTable = () =>
  table(
    ["Position", "Share of searches that open the app"],
    [
      ...TAP_THROUGH_TOP.map((share, index) => [index + 1, percent(share)]),
      ...[11, 15, 20, 30, 50].map((position) => [
        position,
        percent(tapThrough(position)),
      ]),
    ],
  );

const exampleStore = () =>
  STORES.find((candidate) => "us" in MARKET_SIZE[candidate]);

const exampleRange = (store, volume, position) =>
  formatDownloadRange(
    estimatedDownloads({ volume, store, country: "us", position }),
  );

const rangeInWords = () => {
  const store = exampleStore();
  return store ? `, such as "${exampleRange(store, 40, 1)}"` : "";
};

const examples = () => {
  const store = exampleStore();
  if (!store) return "No store has an estimate at the moment.";
  return `The United States, ${STORE_NAMES[store]}:

${table(
  ["Popularity", "At position 1", "At position 5", "At position 10"],
  [20, 40, 60].map((volume) => [
    volume,
    ...[1, 5, 10].map((position) => exampleRange(store, volume, position)),
  ]),
)}`;
};

const numbered = (lines) =>
  lines.map((line, index) => `${index + 1}. ${line}`).join("\n");

const MARKET_METHODS = {
  A: ({ retrievedOn, mobileSharePeriod }) =>
    `Each storefront is scaled against the United States: people with internet access times the share of phones that run the store's system.

Sources, read on ${retrievedOn}:

${numbered([
  "Population, [World Bank](https://data.worldbank.org/indicator/SP.POP.TOTL), CC BY 4.0.",
  "Internet users as a share of population, [International Telecommunication Union through the World Bank](https://data.worldbank.org/indicator/IT.NET.USER.ZS), CC BY 4.0.",
  `Mobile operating system share, the mean of the months ${mobileSharePeriod.from} to ${mobileSharePeriod.to}, [StatCounter Global Stats](https://gs.statcounter.com/os-market-share/mobile/worldwide), CC BY-SA 3.0.`,
])}

The factors below combine these three sources and are shared under CC BY-SA 3.0. A storefront that one of the sources leaves out has no factor.`,
  C: () =>
    "Only the United States has a factor. Every other storefront has no estimate until a factor from a named source has been checked.",
};

const marketTable = () => {
  const codes = [
    ...new Set(STORES.flatMap((store) => Object.keys(MARKET_SIZE[store]))),
  ].sort();
  return table(
    ["Storefront", ...STORES.map((store) => STORE_NAMES[store])],
    codes.map((code) => [
      `\`${code}\``,
      ...STORES.map((store) =>
        code in MARKET_SIZE[store]
          ? factor(MARKET_SIZE[store][code])
          : "no estimate",
      ),
    ]),
  );
};

function render() {
  return `---
title: "Estimated search downloads"
sidebarTitle: Download estimates
description: "How AsoBeast turns popularity and a position into a range of downloads a month, every table and constant behind it, and how it was checked."
icon: calculator
keywords: ["download estimate","search volume","tap through","install rate","market size"]
---

This page is generated from the code, so it cannot drift. The model is version \`${SEARCH_DOWNLOADS_MODEL}\`. The app does not show these figures on any screen yet.

## What is the number?

An estimate of how many downloads a month one search phrase can bring an app at a given position in one storefront. It is always a range${rangeInWords()}.

It is not a measurement. It is never made for a competitor, it says nothing about revenue, and ads above the first result are not modelled. It is worked out when it is read and never stored. Opportunity does not change. No store is asked for anything.

## How is it calculated?

Searches a day, times the share of searches that open the app at its position, times an install rate, times ${DAYS_PER_MONTH} days. That figure is the upper end of the range. The lower end is ${percent(RANGE_LOW_SHARE)} of it. An app that is not ranked has no estimate, and neither has a storefront without a market size factor.

### Searches a day

The popularity on a keyword is turned into searches a day in the United States by these anchor points. Between two points the logarithm of searches moves evenly. Under a store's first point the figure falls in a straight line to zero. The curve follows popularity values, not the lowest popularity Apple happens to list.

${curveTable()}

Google Play popularity is AsoBeast's own model on a scale that was never matched to Apple's, so the two columns can part once checked.

### Position

Positions 1 to 10 have named shares. Past position 10 the share follows one power law through ${percent(tapThrough(10))} at position 10 and ${percent(tapThrough(20))} at position 20.

${tapTable()}

### Install rate

${percent(INSTALL_RATE)} of the people who open the app from search are counted as a download.

### Market size

A market size factor is a stand in: it counts people and not store searches, which nobody publishes. It was not checked country by country, it can be above 1, and it is published as the method gives it. A factor for one store never stands in for the other.

${MARKET_METHODS[MARKET_SIZE_CAPTURED.option](MARKET_SIZE_CAPTURED)}

<Accordion title="Market size factor of every storefront">

${marketTable()}

</Accordion>

## What does it look like?

${examples()}

## How was it checked?

The rule was written down before the comparison ran.

${checkRule()}

${table(
  ["Store", "Result"],
  STORES.map((store) => [STORE_NAMES[store], CHECK_WORDS[resultOf(store)]]),
)}

## Where do the starting figures come from?

The popularity anchors, the shares by position, the install rate and the width of the range start from the method that [RespectASO](https://github.com/respectlytics/respectaso) publishes under AGPL. AsoBeast checks them against its own data as described above and changes them when that check says so.
`;
}

const rendered = render();
if (!CHECK) {
  await writeFile(OUTPUT, rendered, "utf8");
  console.log(`wrote ${OUTPUT}`);
} else {
  const committed = await readFile(OUTPUT, "utf8").catch(() => "");
  if (committed === rendered) {
    console.log(`${OUTPUT} matches the model`);
  } else {
    console.error(
      `${OUTPUT} has drifted from the model, run pnpm docs:estimates`,
    );
    process.exit(1);
  }
}
