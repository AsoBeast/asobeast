"use client";

import { useEffect, useRef, useState } from "react";
import type { StripeEmbeddedCheckout } from "@stripe/stripe-js";
import type { CheckoutTheme } from "@asobeast/shared";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ApiError, startCheckout } from "@/lib/api";
import { announceCheckout, type OpenedCheckout } from "@/lib/checkout-tabs";
import { openAfterPrevious, sessionKeyOf } from "@/lib/embedded-checkout";
import {
  CHECKOUT_OPENED_ELSEWHERE,
  CHECKOUT_REOPENING,
  CHECKOUT_UNREACHABLE,
} from "@/lib/plan-choice";
import { useFocusAfterCommit } from "@/lib/focus-handoff";
import { loadStripeOnce } from "@/lib/stripe-loader";

type MountState = "loading" | "ready" | "failed" | "retrying";

const CHECKOUT_OPEN_TIMEOUT_MS = 35_000;
const OPENING_ELSEWHERE_MS = 2_000;

function failureOf(error: unknown): string {
  return error instanceof ApiError
    ? error.envelope.message
    : CHECKOUT_UNREACHABLE;
}

const isOpeningElsewhere = (error: unknown): boolean =>
  error instanceof ApiError &&
  error.envelope.billing?.reason === "checkout_in_flight";

async function openCheckout(
  priceId: string,
  theme: CheckoutTheme,
): Promise<OpenedCheckout> {
  const signal = AbortSignal.timeout(CHECKOUT_OPEN_TIMEOUT_MS);
  let askedAt = 0;
  const open = () => {
    askedAt = Date.now();
    return startCheckout(priceId, "embedded", theme, signal);
  };
  const session = await open().catch(async (error: unknown) => {
    if (!isOpeningElsewhere(error)) throw error;
    await new Promise((resolve) => setTimeout(resolve, OPENING_ELSEWHERE_MS));
    return open();
  });
  if (!session.clientSecret) throw new Error(CHECKOUT_UNREACHABLE);
  return { clientSecret: session.clientSecret, askedAt };
}

export function EmbeddedCheckout({
  publishableKey,
  priceId,
  theme,
  label,
}: {
  publishableKey: string;
  priceId: string;
  theme: CheckoutTheme;
  label: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const retry = useRef<HTMLButtonElement>(null);
  const handFocus = useFocusAfterCommit();
  const [state, setState] = useState<MountState>("loading");
  const [failure, setFailure] = useState(CHECKOUT_UNREACHABLE);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let checkout: StripeEmbeddedCheckout | null = null;
    let leaveTabs = () => {};
    const close = () => {
      active = false;
      leaveTabs();
      checkout?.destroy();
      checkout = null;
    };
    const closedElsewhere = () => {
      const region = container.current;
      if (region?.contains(document.activeElement)) {
        handFocus(region, document.activeElement);
      }
      close();
      setFailure(CHECKOUT_OPENED_ELSEWHERE);
      setState("failed");
    };
    openAfterPrevious(async () => {
      if (!active) return;
      const stripe = await loadStripeOnce(publishableKey);
      if (!stripe) throw new Error(CHECKOUT_UNREACHABLE);
      if (!active) return;
      const opened = await openCheckout(priceId, theme);
      const leave = announceCheckout(opened, closedElsewhere);
      if (!active) {
        leave();
        return;
      }
      leaveTabs = leave;
      const instance = await stripe.createEmbeddedCheckoutPage({
        clientSecret: opened.clientSecret,
      });
      if (!active || !container.current) {
        instance.destroy();
        return;
      }
      checkout = instance;
      instance.mount(container.current);
      if (retry.current) handFocus(container.current, retry.current);
      setState("ready");
    }).catch((error: unknown) => {
      if (!active) return;
      leaveTabs();
      setFailure(failureOf(error));
      setState("failed");
    });
    return close;
  }, [publishableKey, priceId, theme, attempt, handFocus]);

  return (
    <div className="flex flex-col gap-3">
      {state === "loading" ? (
        <Skeleton className="h-[28rem] w-full rounded-xl" />
      ) : null}
      {state === "failed" || state === "retrying" ? (
        <div className="flex flex-col items-start gap-2 text-body">
          {state === "retrying" ? (
            <p role="status">{CHECKOUT_REOPENING}</p>
          ) : null}
          {state === "failed" ? <p role="alert">{failure}</p> : null}
          <Button
            ref={retry}
            variant="outline"
            aria-disabled={state === "retrying"}
            onClick={() => {
              if (state === "retrying") return;
              setState("retrying");
              setAttempt((count) => count + 1);
            }}
          >
            Try again
          </Button>
        </div>
      ) : null}
      <div
        ref={container}
        id={sessionKeyOf(priceId, theme)}
        className="rounded-xl"
        aria-label={label}
        aria-busy={state === "loading" || state === "retrying"}
        role="region"
        tabIndex={-1}
      />
    </div>
  );
}
