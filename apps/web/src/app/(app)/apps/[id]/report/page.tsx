import type { Metadata } from "next";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { notFound } from "next/navigation";
import { ReportPage } from "@/components/report/ReportPage";
import { reportReads } from "@/components/report/report-reads";
import { getQueryClient } from "@/lib/get-query-client";
import { appDetailOptions, firstRunOptions } from "@/lib/queries";
import { todayUtc } from "@/lib/ranges";

interface ReportRouteProps {
  params: Promise<{ id: string }>;
}

export async function generateMetadata({
  params,
}: ReportRouteProps): Promise<Metadata> {
  const { id } = await params;
  const app = await getQueryClient()
    .fetchQuery(appDetailOptions(id))
    .catch(() => null);
  if (app === null || app.isCompetitor) return {};
  return {
    title: {
      absolute: `ASO report: ${app.name ?? "Untitled app"}, ${todayUtc()}`,
    },
  };
}

export default async function AppReportPage({ params }: ReportRouteProps) {
  const { id } = await params;
  const queryClient = getQueryClient();
  const [app] = await Promise.all([
    queryClient.fetchQuery(appDetailOptions(id)),
    queryClient.prefetchQuery(firstRunOptions(id)),
  ]);
  if (app.isCompetitor) notFound();
  const day = todayUtc();
  const reads = reportReads(app, day);
  void queryClient.prefetchQuery(reads.audit);
  void queryClient.prefetchQuery(reads.summary);
  void queryClient.prefetchQuery(reads.visibility);
  void queryClient.prefetchQuery(reads.keywords);
  void queryClient.prefetchQuery(reads.analysis);
  void queryClient.prefetchQuery(reads.listing);
  void queryClient.prefetchQuery(reads.histogram);
  void queryClient.prefetchQuery(reads.themes);
  void queryClient.prefetchQuery(reads.actions);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <ReportPage app={{ id: app.id, country: app.country }} day={day} />
    </HydrationBoundary>
  );
}
