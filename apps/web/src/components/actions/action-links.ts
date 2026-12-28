import { asksPossibleBrand, type ActionItem } from "@asobeast/shared";
import { LIVE_STATUSES, waitsToChange } from "./action-waiting";
import { wordsToDraft } from "./placement-copy";

const metadataHref = (appId: string, country: string): string =>
  `/apps/${appId}/metadata?market=${country}`;

export function actionHref(item: ActionItem): string {
  const { appId, keywordId, country } = item.scope;
  switch (item.rule) {
    case "keyword.add_uncovered":
    case "keyword.push_to_top10":
      if (keywordId && asksPossibleBrand(item.evidence)) {
        return `/apps/${appId}/keywords?country=${country}&keyword=${keywordId}`;
      }
      return `${metadataHref(appId, country)}${keywordId ? `&keyword=${keywordId}` : ""}`;
    case "keyword.defend":
      return `/apps/${appId}/keywords?country=${country}${keywordId ? `&serp=${keywordId}` : ""}`;
    case "keyword.prune":
      return `/apps/${appId}/keywords?country=${country}&sort=position`;
    case "rank.investigate_drop":
      return `/apps/${appId}/changes?market=${country}&country=${country}`;
    case "serp.hold_volatile":
      return `/apps/${appId}/keywords?country=${country}&sort=volatility`;
    case "metadata.fix_lint":
      return metadataHref(appId, country);
    case "competitor.investigate_overtake":
      return `/apps/${appId}/competitors`;
    case "reviews.investigate_rating_decline":
      return `/apps/${appId}/reviews`;
    case "audit.fix_factor":
    case "listing.ship_update":
      return `/apps/${appId}/audit`;
    case "conversion.investigate_drop":
      return `/apps/${appId}?market=${country}`;
    case "listing.cpp_underperforms":
      return `/apps/${appId}?market=${country}#product-pages`;
    case "reviews.investigate_theme":
      return `/apps/${appId}/reviews?score=1`;
    case "reviews.reply_negative":
      return `/apps/${appId}/reviews?replyState=needs_reply&sort=lowest`;
    case "market.improve_country":
    case "rank.investigate_unexplained_drop":
      return `/apps/${appId}/keywords?country=${country}`;
    default: {
      const never: never = item.rule;
      return never;
    }
  }
}

export function workbenchDraftLink(item: ActionItem): string | null {
  if (!LIVE_STATUSES.includes(item.status)) return null;
  const evidence = item.evidence;
  if (
    evidence?.rule !== "keyword.add_uncovered" &&
    evidence?.rule !== "keyword.push_to_top10"
  ) {
    return null;
  }
  if (evidence.heldBy) return null;
  const placement = evidence.placements?.find((candidate) => candidate.room);
  if (!placement) return null;
  const draft = new URLSearchParams({
    mode: "draft",
    draftField: placement.field,
    draftAdd: wordsToDraft(item.scope.keywordText, placement),
  });
  return `${metadataHref(item.scope.appId, item.scope.country)}&${draft.toString()}`;
}

export const actionDetailHref = (appId: string, actionId: string): string =>
  `/apps/${appId}/actions?action=${encodeURIComponent(actionId)}`;

const SECTION_LABEL: Record<string, string> = {
  metadata: "Metadata",
  keywords: "Keywords",
  competitors: "Competitors",
  changes: "Changes",
  audit: "Audit",
  reviews: "Reviews",
};

export function actionSection(href: string): string {
  const segment = href.split("?")[0].split("/")[3] ?? "";
  return SECTION_LABEL[segment] ?? "the app";
}

export function actionLinkLabel(item: ActionItem): string {
  const section = actionSection(actionHref(item));
  return waitsToChange(item) ? `Open ${section}` : `Fix it in ${section}`;
}
