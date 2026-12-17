import { Suspense, type ReactNode } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { notFound } from "next/navigation";
import { AppHeader } from "@/components/app-detail/AppHeader";
import { AppHeaderSkeleton } from "@/components/app-detail/skeletons";
import { SlowReadNote } from "@/components/layout/SlowReadNote";
import { ApiError } from "@/lib/api";
import { getQueryClient } from "@/lib/get-query-client";
import {
  actionKeys,
  appDetailOptions,
  appKeys,
  listingMarketsOptions,
} from "@/lib/queries";

export default async function AppDetailLayout({
  params,
  children,
}: {
  params: Promise<{ id: string }>;
  children: ReactNode;
}) {
  const { id } = await params;
  const queryClient = getQueryClient();

  try {
    await queryClient.fetchQuery(appDetailOptions(id));
  } catch (error) {
    if (error instanceof ApiError && error.envelope.statusCode === 404) {
      notFound();
    }
    throw error;
  }
  await queryClient.prefetchQuery(listingMarketsOptions(id));

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="flex flex-col gap-6">
        <Suspense fallback={<AppHeaderSkeleton />}>
          <AppHeader id={id} />
        </Suspense>
        {children}
        <SlowReadNote
          reads={[appKeys.detail(id), ...actionKeys.readsOfApp(id)]}
        />
      </div>
    </HydrationBoundary>
  );
}
