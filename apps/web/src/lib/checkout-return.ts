import {
  CHECKOUT_RETURN_COMPLETE,
  CHECKOUT_RETURN_PARAM,
  CHECKOUT_RETURN_PORTAL,
  CHECKOUT_SESSION_PARAM,
  type AccountPlan,
} from "@asobeast/shared";
import { formatMomentDate } from "./format";

const BILLING_RETURNS = [
  CHECKOUT_RETURN_COMPLETE,
  CHECKOUT_RETURN_PORTAL,
] as const;

export type BillingReturn = (typeof BILLING_RETURNS)[number];

export function searchOf(requested: string | null): string {
  if (requested === null) return "";
  const start = requested.indexOf("?");
  return start === -1 ? "" : requested.slice(start);
}

function returnNamed(marker: string | null | undefined): BillingReturn | null {
  return BILLING_RETURNS.find((name) => name === marker) ?? null;
}

export function billingReturnOf(search: string): BillingReturn | null {
  return returnNamed(new URLSearchParams(search).get(CHECKOUT_RETURN_PARAM));
}

export function returnedFromBilling(search: string): boolean {
  return billingReturnOf(search) !== null;
}

export function pageReturnedFromBilling(
  searchParams: Record<string, string | string[] | undefined>,
): boolean {
  const marker = searchParams[CHECKOUT_RETURN_PARAM];
  return returnNamed(Array.isArray(marker) ? marker[0] : marker) !== null;
}

export function checkoutSessionId(search: string): string | undefined {
  if (billingReturnOf(search) !== CHECKOUT_RETURN_COMPLETE) return undefined;
  return new URLSearchParams(search).get(CHECKOUT_SESSION_PARAM) || undefined;
}

export function urlWithoutReturn({
  pathname,
  search,
  hash,
}: Pick<Location, "pathname" | "search" | "hash">): string {
  const params = new URLSearchParams(search);
  params.delete(CHECKOUT_RETURN_PARAM);
  params.delete(CHECKOUT_SESSION_PARAM);
  const rest = params.toString();
  return `${pathname}${rest ? `?${rest}` : ""}${hash}`;
}

export function trialStartedToast(
  plan: AccountPlan,
  zone: string,
): string | null {
  if (!plan.trialing || !plan.renewsAt) return null;
  return `Your free trial has started. The first charge is on ${formatMomentDate(plan.renewsAt, zone)}.`;
}
