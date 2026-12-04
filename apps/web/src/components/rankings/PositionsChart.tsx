import type { RefObject } from "react";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import type { AppAnnotationItem } from "@asobeast/shared";
import { ownMarks, withSpikes } from "@/components/charts/change-marks";
import { ChartKey, type ChartKeyItem } from "@/components/charts/ChartKey";
import { CompetitorReleasesError } from "@/components/charts/CompetitorReleases";
import { markKeyItems } from "@/components/charts/mark-layer";
import type { RankingChartData } from "@/components/charts/pivot";
import { chartMarks, RankingChart } from "@/components/charts/RankingChart";
import { ANNOTATION_LINE_PROPS } from "@/components/charts/theme";
import { useCompetitorReleases } from "@/components/charts/use-competitor-releases";
import { CardContent } from "@/components/ui/card";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { spikeMarks } from "@/lib/funnel-spikes";
import {
  appDetailOptions,
  chartChangesOptions,
  chartSpikesOptions,
} from "@/lib/queries";

const ANNOTATION_KEY: ChartKeyItem = {
  label: "Annotation",
  color: ANNOTATION_LINE_PROPS.stroke,
  mark: "annotation",
};

export function PositionsChart({
  id,
  country,
  days,
  chart,
  annotations,
  chartRef,
}: {
  id: string;
  country: string | undefined;
  days: number;
  chart: RankingChartData;
  annotations: AppAnnotationItem[];
  chartRef: RefObject<HTMLDivElement | null>;
}) {
  const { data: app } = useSuspenseQuery(appDetailOptions(id));
  const changesRead = useQuery(
    chartChangesOptions(id, days, country, { owner: "yours" }),
  );
  const releases = useCompetitorReleases(id, days, country);
  const { data: judged } = useQuery(chartSpikesOptions(id, days, country));
  const marks = [
    ...ownMarks(changesRead.data?.events ?? [], app.store),
    ...withSpikes(releases.marks, judged ? spikeMarks(judged) : []),
  ];
  const drawn = chartMarks(chart, marks, annotations);
  return (
    <CardContent className="flex flex-col gap-2">
      <ChartKey
        label="Chart marks"
        items={[
          ...markKeyItems(drawn.marks),
          ...(drawn.annotations.length > 0 ? [ANNOTATION_KEY] : []),
        ]}
      />
      <RankingChart
        chartRef={chartRef}
        data={chart}
        marks={marks}
        annotations={annotations}
        ownKey
      />
      {failedRead(changesRead) ? (
        <InlineQueryError
          message="The listing changes could not be loaded."
          read={changesRead}
        />
      ) : null}
      <CompetitorReleasesError releases={releases} />
    </CardContent>
  );
}
