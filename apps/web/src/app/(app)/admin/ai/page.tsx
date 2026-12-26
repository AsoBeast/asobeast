import { Suspense } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { AdminAiSettings } from "@/components/admin/AdminAiSettings";
import { AdminAiSkeleton } from "@/components/admin/skeletons";
import { getQueryClient } from "@/lib/get-query-client";
import { adminAiSettingsOptions } from "@/lib/queries";

export default async function AdminAiPage() {
  const queryClient = getQueryClient();
  await queryClient.prefetchQuery(adminAiSettingsOptions);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <Suspense fallback={<AdminAiSkeleton />}>
        <AdminAiSettings />
      </Suspense>
    </HydrationBoundary>
  );
}
