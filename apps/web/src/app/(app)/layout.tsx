import type { ReactNode } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { AuthGate } from "@/components/auth/AuthGate";
import { ChecklistPill } from "@/components/checklist/ChecklistPill";
import { AlertsSeenProvider } from "@/components/layout/AlertsSeen";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { InsetHeader } from "@/components/layout/InsetHeader";
import { OfflineNotice } from "@/components/layout/OfflineNotice";
import { SystemBanner } from "@/components/layout/SystemBanner";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ALERTS_SEEN_COOKIE_NAME, parseSeen } from "@/lib/alerts-seen";
import { entryDestination, REQUESTED_PATH_HEADER } from "@/lib/auth-routes";
import { returnedFromBilling, searchOf } from "@/lib/checkout-return";
import { getQueryClient } from "@/lib/get-query-client";
import {
  runStatusOptions,
  storeHealthOptions,
  workspaceChecklistOptions,
  workspaceDeletionOptions,
} from "@/lib/queries";
import {
  SIDEBAR_COOKIE_NAME,
  sidebarOpenFromCookie,
} from "@/lib/sidebar-cookie";
import { timePreferenceOf } from "@/lib/time-preference";
import { PreferredTimeProvider } from "@/lib/use-viewer-zone";
import { viewerWhenAnswered } from "@/lib/viewer";
import { MAIN_CONTENT_ID } from "@/lib/main-content";

export default async function AppLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const cookieStore = await cookies();
  const sidebarOpen = sidebarOpenFromCookie(
    cookieStore.get(SIDEBAR_COOKIE_NAME)?.value,
  );
  const alertsSeenAt = parseSeen(
    cookieStore.get(ALERTS_SEEN_COOKIE_NAME)?.value,
  );
  const requested = (await headers()).get(REQUESTED_PATH_HEADER);
  const user = await viewerWhenAnswered();
  if (user?.entryStep && !returnedFromBilling(searchOf(requested))) {
    redirect(entryDestination(user, null));
  }
  const shellClient = getQueryClient();
  if (user) {
    await Promise.all([
      shellClient.prefetchQuery(workspaceChecklistOptions),
      shellClient.prefetchQuery(runStatusOptions),
      shellClient.prefetchQuery(storeHealthOptions),
      shellClient.prefetchQuery(workspaceDeletionOptions),
    ]);
  }

  return (
    <PreferredTimeProvider preferred={timePreferenceOf(user)}>
      <HydrationBoundary state={dehydrate(shellClient)}>
        <AlertsSeenProvider initial={alertsSeenAt}>
          <SidebarProvider defaultOpen={sidebarOpen}>
            <AppSidebar />
            <SidebarInset>
              <InsetHeader />
              <AuthGate>
                <main
                  id={MAIN_CONTENT_ID}
                  tabIndex={-1}
                  className="page-gutter flex-1 py-6 outline-none sm:[--gutter:1.5rem]"
                >
                  <SystemBanner />
                  {children}
                  <ChecklistPill />
                </main>
              </AuthGate>
              <OfflineNotice />
            </SidebarInset>
          </SidebarProvider>
        </AlertsSeenProvider>
      </HydrationBoundary>
    </PreferredTimeProvider>
  );
}
