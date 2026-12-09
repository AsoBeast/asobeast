"use client";

import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { Badge } from "@/components/ui/badge";
import { MetricStrip, StatTile } from "@/components/ui/stat-tile";
import { actionActivityScope, queueFilters } from "@/lib/action-filters";
import {
  actionActivityOptions,
  actionsOptions,
  actionSummaryFor,
} from "@/lib/queries";
import { useViewerZone } from "@/lib/use-viewer-zone";
import { overviewTiles } from "./overview-tiles";

export function ActionOverview({ appId }: { appId?: string }) {
  const { data: summary } = useSuspenseQuery(actionSummaryFor(appId));
  const { data: activity } = useSuspenseQuery(
    actionActivityOptions(actionActivityScope(appId)),
  );
  const { data: todo } = useQuery(actionsOptions(queueFilters(), appId));
  const zone = useViewerZone();

  return (
    <MetricStrip columns={4} label="Queue figures">
      {overviewTiles(summary, activity, todo?.items ?? [], zone).map((tile) => (
        <StatTile
          key={tile.label}
          label={tile.label}
          value={tile.value}
          note={tile.note}
          delta={
            tile.delta ? (
              <Badge variant="flat" className="numeric">
                {tile.delta}
              </Badge>
            ) : null
          }
        />
      ))}
    </MetricStrip>
  );
}
