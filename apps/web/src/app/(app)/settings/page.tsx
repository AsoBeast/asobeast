import { Suspense } from "react";
import { dehydrate, HydrationBoundary } from "@tanstack/react-query";
import { PlanSection } from "@/components/settings/PlanSection";
import { TeamCard } from "@/components/settings/TeamCard";
import { TimeCard } from "@/components/settings/TimeCard";
import { ChecklistSettingsCard } from "@/components/checklist/ChecklistSettingsCard";
import { PageHeader } from "@/components/layout/PageHeader";
import { SectionBoundary } from "@/components/layout/SectionBoundary";
import { ReplyTemplatesCard } from "@/components/settings/ReplyTemplatesCard";
import { SettingsIndex } from "@/components/settings/SettingsIndex";
import { SettingsSection } from "@/components/settings/SettingsSection";
import { BudgetCard } from "@/components/settings/BudgetCard";
import { DeliveryCard } from "@/components/settings/DeliveryCard";
import { EmailAlertsCard } from "@/components/settings/EmailAlertsCard";
import { WebhooksCard } from "@/components/settings/WebhooksCard";
import { WorkspaceDeletionCard } from "@/components/settings/WorkspaceDeletionCard";
import {
  BudgetCardSkeleton,
  DeliveryCardSkeleton,
  EmailAlertsCardSkeleton,
  WebhooksCardSkeleton,
} from "@/components/settings/skeletons";
import { pageReturnedFromCheckout } from "@/lib/checkout-return";
import { getQueryClient } from "@/lib/get-query-client";
import {
  accountPlanOptions,
  alertDeliveryOptions,
  alertsConfigOptions,
  budgetOptions,
  emailAlertsOptions,
  replyTemplatesOptions,
  webhooksOptions,
} from "@/lib/queries";
import { viewerIsOperator } from "@/lib/viewer";

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const returnedFromCheckout = pageReturnedFromCheckout(await searchParams);
  const queryClient = getQueryClient();
  const [operator] = await Promise.all([
    viewerIsOperator(),
    returnedFromCheckout
      ? undefined
      : queryClient.prefetchQuery(accountPlanOptions),
    queryClient.prefetchQuery(webhooksOptions),
    queryClient.prefetchQuery(emailAlertsOptions),
    queryClient.prefetchQuery(alertsConfigOptions),
    queryClient.prefetchQuery(alertDeliveryOptions),
    queryClient.prefetchQuery(budgetOptions),
    queryClient.prefetchQuery(replyTemplatesOptions),
  ]);

  return (
    <HydrationBoundary state={dehydrate(queryClient)}>
      <div className="@container/settings">
        <div className="mx-auto grid w-full max-w-[59rem] grid-cols-1 gap-x-12 @[59rem]/settings:grid-cols-[11rem_minmax(0,1fr)]">
          <SettingsIndex
            operator={operator}
            className="hidden @[59rem]/settings:block"
          />
          <div className="page-reading flex flex-col gap-8">
            <PageHeader title="Settings" />

            <PlanSection />

            {operator ? (
              <SettingsSection
                id="daily-capacity"
                title="Capacity"
                headed={false}
              >
                <SectionBoundary title="Capacity could not be loaded">
                  <Suspense fallback={<BudgetCardSkeleton />}>
                    <BudgetCard />
                  </Suspense>
                </SectionBoundary>
              </SettingsSection>
            ) : null}

            <SettingsSection
              id="getting-started"
              title="Getting started"
              headed={false}
            >
              <ChecklistSettingsCard />
            </SettingsSection>

            <SettingsSection id="alerts" title="Alerts">
              <section>
                <SectionBoundary title="Delivery could not be loaded">
                  <Suspense fallback={<DeliveryCardSkeleton />}>
                    <DeliveryCard />
                  </Suspense>
                </SectionBoundary>
              </section>
              <section id="webhooks" className="scroll-mt-20">
                <SectionBoundary title="Webhooks could not be loaded">
                  <Suspense fallback={<WebhooksCardSkeleton />}>
                    <WebhooksCard />
                  </Suspense>
                </SectionBoundary>
              </section>
              <section id="email-alerts" className="scroll-mt-20">
                <SectionBoundary title="Email alerts could not be loaded">
                  <Suspense fallback={<EmailAlertsCardSkeleton />}>
                    <EmailAlertsCard />
                  </Suspense>
                </SectionBoundary>
              </section>
            </SettingsSection>

            <SettingsSection
              id="reply-templates"
              title="Reply templates"
              headed={false}
            >
              <ReplyTemplatesCard />
            </SettingsSection>

            <SettingsSection
              id="time"
              title="Time zone and clock"
              headed={false}
            >
              <TimeCard />
            </SettingsSection>

            <SettingsSection id="team" title="Team" headed={false}>
              <TeamCard />
            </SettingsSection>

            <SettingsSection id="workspace" title="Workspace" headed={false}>
              <WorkspaceDeletionCard />
            </SettingsSection>
          </div>
        </div>
      </div>
    </HydrationBoundary>
  );
}
