import { Suspense } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { notFound } from "next/navigation";
import { LocalizationSwitcher } from "@/components/app-detail/LocalizationSwitcher";
import { MarketSwitcher } from "@/components/app-detail/MarketSwitcher";
import { MarketSwitcherSkeleton } from "@/components/app-detail/skeletons";
import { PageHeader } from "@/components/layout/PageHeader";
import { MetadataAuditView } from "@/components/metadata/MetadataAuditView";
import { MetadataModeSwitch } from "@/components/metadata/MetadataModeSwitch";
import { MetadataStatusLine } from "@/components/metadata/MetadataStatusLine";
import {
  MetadataAuditSkeleton,
  MetadataStatusSkeleton,
} from "@/components/metadata/skeletons";
import { EmptyState } from "@/components/ui/empty-state";
import { ApiError, getMetadataAssistantStatus } from "@/lib/api";
import { ownsKeywordFields } from "@/lib/app-localizations";
import { getQueryClient } from "@/lib/get-query-client";
import { queryMarket, resolveLocalization, resolveMarket } from "@/lib/market";
import {
  appDetailOptions,
  appListingOptions,
  appLocalizationsOptions,
  keywordCountriesOptions,
  listingMarketsOptions,
  marketSuggestionsOptions,
  metadataAuditOptions,
  screenshotsOptions,
} from "@/lib/queries";
import { refusedWithWait } from "@/lib/query-retry";
import { localizationParser, marketParser } from "@/lib/search-params";
import { viewerWhenAnswered } from "@/lib/viewer";

export default async function MetadataPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    market?: string | string[];
    localization?: string | string[];
  }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const requested = marketParser.parseServerSide(query.market);
  const queryClient = getQueryClient();
  const [app, markets] = await Promise.all([
    queryClient.fetchQuery(appDetailOptions(id)),
    queryClient.fetchQuery(listingMarketsOptions(id)).catch(() => []),
  ]);
  const market = resolveMarket(requested, markets, app.country);
  const localization =
    resolveLocalization(
      localizationParser.parseServerSide(query.localization),
      markets,
      market,
    ) ?? undefined;

  const readable = await queryClient
    .fetchQuery(
      metadataAuditOptions(id, queryMarket(market, app.country), localization),
    )
    .then(() => true)
    .catch((err: unknown) => {
      if (err instanceof ApiError && err.envelope.statusCode === 404)
        notFound();
      return refusedWithWait(err);
    });
  if (!readable) {
    return (
      <EmptyState
        title="No metadata audit yet"
        body="The audit appears once a snapshot of this listing is stored."
        className="page-wide"
      />
    );
  }
  const isAppStore = app.store === "APP_STORE";
  const keywordFields = ownsKeywordFields(app);
  if (isAppStore) {
    void queryClient.prefetchQuery(
      screenshotsOptions(id, queryMarket(market, app.country), localization),
    );
  }
  const [keywordMarkets, assistant, signedInUser] = await Promise.all([
    isAppStore
      ? queryClient.fetchQuery(keywordCountriesOptions(id)).catch(() => null)
      : null,
    getMetadataAssistantStatus().catch(() => null),
    keywordFields ? viewerWhenAnswered() : null,
    queryClient.prefetchQuery(
      appListingOptions(id, queryMarket(market, app.country)),
    ),
    keywordFields
      ? queryClient.prefetchQuery(appLocalizationsOptions(id))
      : null,
    keywordFields
      ? queryClient.prefetchQuery(marketSuggestionsOptions(id))
      : null,
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="page-wide @container/metadata flex flex-col gap-6">
        <PageHeader title="Metadata" titleHidden>
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
            <Suspense fallback={<MetadataStatusSkeleton />}>
              <MetadataStatusLine id={id} keywordFields={keywordFields} />
            </Suspense>
            <Suspense fallback={<MarketSwitcherSkeleton />}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <MarketSwitcher id={id} />
                <LocalizationSwitcher id={id} />
                {app.isCompetitor ? null : <MetadataModeSwitch />}
              </div>
            </Suspense>
          </div>
        </PageHeader>
        <Suspense fallback={<MetadataAuditSkeleton />}>
          <MetadataAuditView
            id={id}
            canDraft={assistant?.configured === true}
            draftable={app.isCompetitor !== true}
            hasLocalizations={keywordMarkets !== null}
            keywordFields={keywordFields}
            ownerWhileLoading={signedInUser?.role === "owner"}
          />
        </Suspense>
      </div>
    </HydrationBoundary>
  );
}
