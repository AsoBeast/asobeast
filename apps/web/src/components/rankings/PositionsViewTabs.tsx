"use client";

import { Tabs, TabsList, TabsOption } from "@/components/ui/tabs";
import {
  RANKINGS_VIEWS,
  rankingsViewParser,
  type RankingsView,
} from "@/lib/search-params";

const VIEW_LABELS: Record<RankingsView, string> = {
  chart: "Chart",
  days: "By day",
  compare: "Compare",
};

export function PositionsViewTabs({
  value,
  onChange,
}: {
  value: RankingsView;
  onChange: (view: RankingsView | null) => void;
}) {
  return (
    <Tabs
      value={value}
      onValueChange={(next) => onChange(rankingsViewParser.parse(next))}
    >
      <TabsList aria-label="Positions view" className="print:hidden">
        {RANKINGS_VIEWS.map((view) => (
          <TabsOption key={view} value={view}>
            {VIEW_LABELS[view]}
          </TabsOption>
        ))}
      </TabsList>
    </Tabs>
  );
}
