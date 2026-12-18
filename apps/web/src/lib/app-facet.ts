import type { AppListItem } from "@asobeast/shared";
import { storeLabel } from "./format";

const facetLabel = ({ name, store, country }: AppListItem): string =>
  `${name ?? "Untitled app"} · ${storeLabel(store)} · ${country.toUpperCase()}`;

export function appFacetLabels(
  apps: readonly AppListItem[] | undefined,
  selected: readonly string[],
): Map<string, string> {
  const labels = new Map((apps ?? []).map((app) => [app.id, facetLabel(app)]));
  for (const id of selected) {
    if (!labels.has(id)) labels.set(id, id);
  }
  return labels;
}
