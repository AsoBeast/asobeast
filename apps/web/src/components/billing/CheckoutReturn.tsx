"use client";

import { useEffect, useRef } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { CHECKOUT_RETURN_COMPLETE } from "@asobeast/shared";
import { toast } from "sonner";
import { ApiError, reconcileBilling } from "@/lib/api";
import { entryDestination } from "@/lib/auth-routes";
import {
  billingReturnOf,
  checkoutSessionId,
  trialStartedToast,
  urlWithoutReturn,
} from "@/lib/checkout-return";
import { PLAN_FOLLOWS, PLAN_NOT_CHECKED } from "@/lib/plan-choice";
import {
  accountPlanOptions,
  authMeOptions,
  invalidateAuth,
  refetchAuth,
} from "@/lib/queries";
import { useZoneNow } from "@/lib/use-viewer-zone";

const SETTLED_REFUSALS: ReadonlySet<number> = new Set([400, 401, 403, 404]);

function refused(error: unknown): boolean {
  return (
    error instanceof ApiError && SETTLED_REFUSALS.has(error.envelope.statusCode)
  );
}

function forgetReturn(): void {
  window.history.replaceState(null, "", urlWithoutReturn(window.location));
}

function refreshedAccount(client: QueryClient) {
  const account = client.getQueryState(authMeOptions.queryKey);
  return account?.isInvalidated ? undefined : account?.data;
}

function leaveForTheOwedStep(client: QueryClient): void {
  const user = refreshedAccount(client);
  if (!user?.entryStep) return;
  const destination = entryDestination(user, null);
  if (window.location.pathname !== destination) {
    window.location.replace(destination);
  }
}

function sayThePlanFollows(client: QueryClient): void {
  toast.error(PLAN_NOT_CHECKED, {
    description: PLAN_FOLLOWS,
    duration: Infinity,
  });
  invalidateAuth(client);
}

export function CheckoutReturn() {
  const client = useQueryClient();
  const zoneNow = useZoneNow();
  const settled = useRef(false);

  useEffect(() => {
    const { search } = window.location;
    const returnedFrom = billingReturnOf(search);
    if (settled.current || !returnedFrom) return;
    settled.current = true;

    void reconcileBilling(checkoutSessionId(search))
      .then(
        async () => {
          const [plan] = await Promise.all([
            client.fetchQuery({ ...accountPlanOptions, staleTime: 0 }),
            client.ensureQueryData(authMeOptions).catch(() => undefined),
          ]);
          const welcome =
            returnedFrom === CHECKOUT_RETURN_COMPLETE
              ? trialStartedToast(plan, zoneNow())
              : null;
          if (welcome) toast.success(welcome);
          await refetchAuth(client);
          forgetReturn();
          leaveForTheOwedStep(client);
        },
        async (error: unknown) => {
          if (!refused(error)) return sayThePlanFollows(client);
          try {
            await refetchAuth(client);
          } finally {
            forgetReturn();
            leaveForTheOwedStep(client);
          }
        },
      )
      .catch(() => sayThePlanFollows(client));
  }, [client, zoneNow]);

  return null;
}
