import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

const ABOVE_CHECKLIST_PILL =
  "in-[body:has([data-slot=checklist-pill])]:bottom-[calc(max(1rem,env(safe-area-inset-bottom))+3.5rem)]";

export function PendingPill({
  text,
  className,
}: {
  text: string | null;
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
            "flex animate-in items-center gap-2 rounded-full border bg-popover px-3 py-1.5 text-body text-popover-foreground shadow-overlay duration-150 fade-in-0 fill-mode-backwards",
            className,
          )}
        >
          <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
          <span>{text}</span>
        </span>
      )}
    </div>
  );
}
