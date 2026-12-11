import { spikeHeadline, type AlertEventItem } from "@asobeast/shared";
import { exactKeywordSearch } from "@/components/keywords/keyword-search";
import { tableHref } from "@/components/top-charts/chart-params";
import { sectionLink } from "@/lib/app-sections";

export function alertEventHref(item: AlertEventItem): string | null {
  const { payload, primaryAppId } = item;
  switch (payload.event) {
    case "rank.dropped":
    case "rank.improved":
    case "rank.milestone":
    case "rank.first":
      return sectionLink(primaryAppId, "keywords", {
        country: payload.keyword.country,
        q: exactKeywordSearch(payload.keyword.text),
      });
    case "rank.overtaken":
      return sectionLink(primaryAppId, "competitors", {
        country: payload.keyword.country,
        keyword: payload.keyword.id,
      });
    case "serp.entrant":
      return sectionLink(primaryAppId, "keywords", {
        country: payload.keyword.country,
        serp: payload.keyword.id,
        serpDate: payload.date,
      });
    case "metadata.changed":
      return sectionLink(primaryAppId, "changes");
    case "review.negative":
      return sectionLink(primaryAppId, "reviews", {
        score: String(payload.review.score),
      });
    case "rating.dropped":
    case "review.spike":
      return sectionLink(primaryAppId, "reviews");
    case "app.delisted":
      return sectionLink(primaryAppId, "");
    case "funnel.browse_spike":
    case "funnel.install_spike":
    case "funnel.new_market": {
      const { country } = spikeHeadline(payload);
      return sectionLink(primaryAppId, "", country ? { market: country } : {});
    }
    case "app.unlisted_market":
      return sectionLink(primaryAppId, "keywords", { country: payload.market });
    case "action.opened":
      return `/actions?${new URLSearchParams({ action: payload.action.id }).toString()}`;
    case "chart.entered":
    case "chart.left":
    case "chart.milestone":
      return tableHref(payload.chart, { date: payload.date });
    case "review.new":
    case "digest.weekly":
      return null;
    default: {
      const never: never = payload;
      return never;
    }
  }
}
