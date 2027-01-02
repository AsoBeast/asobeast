"use client";

import type { StoreFunnelSource } from "@asobeast/shared";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  FUNNEL_PAGE_SOURCES,
  FUNNEL_PAGE_SOURCE_LABELS,
} from "@/lib/funnel-pages";
import { funnelPageSourceParser } from "@/lib/search-params";

export function FunnelPageSourceSelect({
  value,
  onValueChange,
}: {
  value: StoreFunnelSource;
  onValueChange: (next: StoreFunnelSource) => void;
}) {
  const label = FUNNEL_PAGE_SOURCE_LABELS[value];
  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const chosen = funnelPageSourceParser.parse(next);
        if (chosen !== null) onValueChange(chosen);
      }}
    >
      <SelectTrigger
        aria-label={`Traffic source, ${label}`}
        className="max-w-full print:hidden"
      >
        <SelectValue>{label}</SelectValue>
      </SelectTrigger>
      <SelectContent align="end">
        {FUNNEL_PAGE_SOURCES.map((option) => (
          <SelectItem key={option} value={option}>
            {FUNNEL_PAGE_SOURCE_LABELS[option]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
