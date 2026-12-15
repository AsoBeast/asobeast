import { momentDay, zoneDayStart } from "@/lib/format";
import { dayBefore } from "@/lib/utc-day";

export const RECENT_ALERT_DAYS = 7;

export function recentAlertsSince(now: number, zone: string): string {
  return zoneDayStart(
    dayBefore(momentDay(now, zone), RECENT_ALERT_DAYS - 1),
    zone,
  );
}
