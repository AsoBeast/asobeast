"use client";

import { Loader2 } from "lucide-react";
import { StatusPill } from "@/components/layout/StatusPill";
import { useOffline } from "@/lib/offline";

export function PendingPill({
  text,
  className,
}: {
  text: string | null;
  className?: string;
}) {
  const offline = useOffline();
  return (
    <StatusPill
      text={offline ? null : text}
      icon={<Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />}
      className={className}
    />
  );
}
