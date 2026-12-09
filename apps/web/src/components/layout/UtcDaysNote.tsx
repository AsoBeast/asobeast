import { UTC_DAYS_NOTE } from "@/lib/utc-day";
import { cn } from "@/lib/utils";

export function UtcDaysNote({ className }: { className?: string }) {
  return (
    <span className={cn("text-label text-faint-foreground", className)}>
      {UTC_DAYS_NOTE}
    </span>
  );
}
