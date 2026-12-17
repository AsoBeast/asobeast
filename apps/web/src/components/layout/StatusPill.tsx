import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const ABOVE_CHECKLIST_PILL =
  "in-[body:has([data-slot=checklist-pill])]:bottom-[calc(max(1rem,env(safe-area-inset-bottom))+3.5rem)]";

export function StatusPill({
  text,
  icon,
  className,
}: {
  text: string | null;
  icon: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="status"
      className={cn(
        "pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4 print:hidden",
        ABOVE_CHECKLIST_PILL,
      )}
    >
      {text === null ? null : (
        <span
          className={cn(
            "flex items-center gap-2 rounded-full border bg-popover px-3 py-1.5 text-body text-popover-foreground shadow-overlay",
            className,
          )}
        >
          {icon}
          <span>{text}</span>
        </span>
      )}
    </div>
  );
}
