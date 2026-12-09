import { z } from "zod";
import { COUNTRY_PATTERN, QUERY_BOUNDS } from "@asobeast/shared";
import { utcDate } from "./calendar-date";
import { defineReadTool, seg, type ReadTool } from "./define";

const appId = z.string().describe("The app id from list_apps.");

const { default: defaultDays, max: maxDays } = QUERY_BOUNDS.peerComparisonDays;

export const MARKET_SIGNAL_TOOLS: ReadTool[] = [
  defineReadTool({
    name: "peer_comparison",
    title: "Peer comparison",
    description: `Compares, in one market, the share of an app's tracked keywords whose top 10 holds the app with the same share for the apps that sit most often in those top 10s. The share is the percentage of the live keywords whose newest top 10 holds the app: live counts the app's tracked keywords in the market, active or paused, with a list from the app's own check on that day or the three days before, so it can be below keywords. Each line ends on the last day up to to (today by default) on which the app's check ran, is chained back from its share and moves only when a keyword checked within three days gains or loses a top 10 place, so adding or pausing keywords never moves it. Peers are every tracked competitor plus up to 10 apps most often in those top 10s on at least 5 keywords or 5 percent of them, whichever is more; apps of the same developer are listed with sameDeveloper but not pooled, and pool needs at least 3 pooled peers. When own.change is clearly negative while pool.change stays near 0, the fall is the app's own; when both fall together, the search results of the market moved. fellLikeYou counts pooled peers that fell at least half as far, and is null unless the app fell by a point or more and pool is set. Changes and shares are in points of the app's own keywords. status thin means fewer than 10 live keywords, or no check in the window when live is 0, and noKeywords none in the market; both answer no days. searchChanges names the days whose steps may compare two ways the instance read the store's search: the day it changed and up to three days after. A competitor id is refused; ask with its primary app.`,
    inputSchema: z.object({
      appId,
      from: utcDate
        .optional()
        .describe(
          `Inclusive start date (YYYY-MM-DD). Defaults to ${defaultDays} days before to; the span is at most ${maxDays} days.`,
        ),
      to: utcDate
        .optional()
        .describe("Inclusive end date (YYYY-MM-DD). Defaults to today, UTC."),
      country: z
        .string()
        .regex(COUNTRY_PATTERN)
        .optional()
        .describe(
          "Two-letter storefront code. Defaults to the app's home storefront; the comparison always reads one market.",
        ),
    }),
    request: ({ appId, from, to, country }) => ({
      path: `/apps/${seg(appId)}/peer-comparison`,
      params: { from, to, country },
    }),
    unavailableOn404:
      "Peer comparison is not available on this instance; it needs a newer asobeast API.",
  }),
];
