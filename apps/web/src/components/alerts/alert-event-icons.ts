import {
  Bell,
  ChartNoAxesColumn,
  ChartNoAxesColumnDecreasing,
  CircleOff,
  Download,
  Eye,
  FileText,
  ListChecks,
  LogIn,
  MapPinOff,
  MapPinPlus,
  Medal,
  MessagesSquare,
  Sparkles,
  Star,
  StarHalf,
  StarPlus,
  Swords,
  TrendingDown,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from "lucide-react";
import type { AlertFeedEvent } from "@asobeast/shared";

export type AlertEventTone = "down" | "up" | "neutral";

interface AlertEventIcon {
  icon: LucideIcon;
  tone: AlertEventTone;
}

const ALERT_EVENT_ICONS: Record<AlertFeedEvent, AlertEventIcon> = {
  "metadata.changed": { icon: FileText, tone: "neutral" },
  "rank.dropped": { icon: TrendingDown, tone: "down" },
  "rank.improved": { icon: TrendingUp, tone: "up" },
  "rank.milestone": { icon: Medal, tone: "neutral" },
  "rank.first": { icon: Sparkles, tone: "up" },
  "rank.overtaken": { icon: Swords, tone: "down" },
  "review.negative": { icon: Star, tone: "down" },
  "serp.entrant": { icon: LogIn, tone: "neutral" },
  "action.opened": { icon: ListChecks, tone: "neutral" },
  "chart.entered": { icon: ChartNoAxesColumn, tone: "up" },
  "chart.left": { icon: ChartNoAxesColumnDecreasing, tone: "down" },
  "chart.milestone": { icon: Trophy, tone: "neutral" },
  "rating.dropped": { icon: StarHalf, tone: "down" },
  "review.spike": { icon: MessagesSquare, tone: "neutral" },
  "app.delisted": { icon: CircleOff, tone: "down" },
  "app.unlisted_market": { icon: MapPinOff, tone: "down" },
  "funnel.browse_spike": { icon: Eye, tone: "up" },
  "funnel.install_spike": { icon: Download, tone: "up" },
  "funnel.new_market": { icon: MapPinPlus, tone: "up" },
  "competitor.rating_spike": { icon: StarPlus, tone: "neutral" },
};

const UNKNOWN_EVENT_ICON: AlertEventIcon = { icon: Bell, tone: "neutral" };

export const alertEventIcon = (event: AlertFeedEvent): AlertEventIcon =>
  ALERT_EVENT_ICONS[event] ?? UNKNOWN_EVENT_ICON;

export const ALERT_TONE_CLASS: Record<AlertEventTone, string> = {
  down: "text-destructive",
  up: "text-success",
  neutral: "text-muted-foreground",
};
