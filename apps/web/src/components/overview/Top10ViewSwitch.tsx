"use client";

import { useQueryState } from "nuqs";
import { Tabs, TabsList, TabsOption } from "@/components/ui/tabs";
import {
  TOP10_VIEWS,
  top10ViewParser,
  type Top10View,
} from "@/lib/search-params";

const TOP10_VIEW_LABELS: Record<Top10View, string> = {
  bands: "Rank bands",
  peers: "Against peers",
};

export function Top10ViewSwitch() {
  const [view, setView] = useQueryState("top10", top10ViewParser);
  return (
    <Tabs
      value={view}
      onValueChange={(next) => {
        const chosen = TOP10_VIEWS.find((option) => option === next);
        if (chosen !== undefined) void setView(chosen);
      }}
    >
      <TabsList aria-label="Top 10 chart" className="print:hidden">
        {TOP10_VIEWS.map((option) => (
          <TabsOption key={option} value={option}>
            {TOP10_VIEW_LABELS[option]}
          </TabsOption>
        ))}
      </TabsList>
    </Tabs>
  );
}
