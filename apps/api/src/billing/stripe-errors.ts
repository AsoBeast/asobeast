import type Stripe from 'stripe';

export function isMissingResource(error: unknown): boolean {
  const stripeError = error as Partial<Stripe.errors.StripeError> | null;
  return (
    stripeError?.code === 'resource_missing' || stripeError?.statusCode === 404
  );
}

const REFUSED_REQUESTS: ReadonlySet<string> = new Set([
  'StripeInvalidRequestError',
  'StripePermissionError',
]);

export function isRefusedRequest(
  error: unknown,
): error is Stripe.errors.StripeError {
  return (
    error instanceof Error &&
    'type' in error &&
    typeof error.type === 'string' &&
    REFUSED_REQUESTS.has(error.type)
  );
}
