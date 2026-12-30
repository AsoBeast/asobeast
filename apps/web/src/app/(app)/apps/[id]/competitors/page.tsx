import { cookies } from "next/headers";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { COMPETITOR_SECTION } from "@/components/competitors/competitor-sections";
import { CompetitorsView } from "@/components/competitors/CompetitorsView";
import { KNOWN_SECTIONS } from "@/components/layout/known-sections";
import {
  COLLAPSED_COOKIE_NAME,
  parseCollapsed,
} from "@/lib/collapsed-sections";
import { getQueryClient } from "@/lib/get-query-client";
import { LEDE_CHANGE_DAYS } from "@/components/competitors/competitor-lede";
import {
  changesOptions,
  competitorsOptions,
  discoveryOptions,
} from "@/lib/queries";
import { discoveryDaysParser } from "@/lib/search-params";

export default async function CompetitorsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ days?: string | string[] }>;
}) {
  const { id } = await params;
  const days = discoveryDaysParser.parseServerSide((await searchParams).days);

  const collapsed = parseCollapsed(
    (await cookies()).get(COLLAPSED_COOKIE_NAME)?.value,
    KNOWN_SECTIONS,
  );

  const queryClient = getQueryClient();
  if (!collapsed.has(COMPETITOR_SECTION.discovery)) {
    void queryClient.prefetchQuery(discoveryOptions(id, days));
  }
  await Promise.all([
    queryClient.prefetchQuery(competitorsOptions(id)),
    queryClient.prefetchQuery(changesOptions(id, LEDE_CHANGE_DAYS)),
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="page-full">
        <CompetitorsView id={id} collapsed={[...collapsed]} />
      </div>
    </HydrationBoundary>
  );
}
