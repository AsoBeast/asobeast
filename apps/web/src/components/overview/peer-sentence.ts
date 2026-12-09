import type { PeerComparison } from "@asobeast/shared";
import { formatNumber } from "@/lib/format";

const pointsFormatter = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
  signDisplay: "exceptZero",
});

export function formatPoints(value: number): string {
  return `${pointsFormatter.format(value).replace("-", "−")} points`;
}

export function peerSentence(data: PeerComparison): string {
  const { pool, fellLikeYou } = data;
  if (pool === null) {
    return "Fewer than 3 apps share your top 10s often enough to draw a peers' line, so only your own share is shown.";
  }
  const own = formatPoints(data.own.change ?? 0);
  const peers = formatPoints(pool.change ?? 0);
  const n = formatNumber(pool.peers);
  if (fellLikeYou === null) {
    return `Your top 10 share moved ${own} over these days and your ${n} peers moved ${peers}.`;
  }
  if (fellLikeYou === 0) {
    return `Your top 10 share moved ${own} over these days while your ${n} peers moved ${peers}. None of them fell like you, so the fall looks like your own.`;
  }
  const k = formatNumber(fellLikeYou);
  if (fellLikeYou * 2 <= pool.peers) {
    return `Your top 10 share moved ${own} over these days and your ${n} peers moved ${peers}. ${k} of them fell at least half as far as you.`;
  }
  return `Your top 10 share moved ${own} over these days and your ${n} peers moved ${peers}. ${k} of them fell at least half as far, so the results of this market moved.`;
}
