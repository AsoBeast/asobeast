import { PRODUCT_NAME } from "@/lib/brand";
import { graphemesOf } from "@/lib/text-fit";
import type { CardSizeName } from "./share-card/card-layout";

const MAX_PART_LENGTH = 40;
const FILENAME_PREFIX = PRODUCT_NAME.toLowerCase();

export function slugPart(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, "-")
    .replace(/^-+/, "");
  return graphemesOf(slug)
    .slice(0, MAX_PART_LENGTH)
    .join("")
    .replace(/-+$/, "");
}

export interface ChartImageName {
  chart:
    | "rankings"
    | "position-history"
    | "opportunity-map"
    | "rankings-card"
    | "position-card"
    | "visibility-card";
  appName: string | null;
  appId: string;
  keyword?: string;
  from: string;
  to: string;
  size?: CardSizeName;
}

export function chartImageFilename(name: ChartImageName): string {
  const app = slugPart(name.appName ?? "") || slugPart(name.appId);
  const parts = [
    FILENAME_PREFIX,
    name.chart,
    app,
    slugPart(name.keyword ?? ""),
    name.from,
    name.to,
    name.size ?? "",
  ].filter((part) => part !== "");
  return `${parts.join("-")}.png`;
}
