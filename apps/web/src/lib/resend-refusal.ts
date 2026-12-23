import { ApiError } from "@/lib/api";

export function resendRefusal(error: Error | null): string {
  const envelope = error instanceof ApiError ? error.envelope : null;
  if (envelope?.statusCode === 401)
    return "Sign in first, then ask for a new link.";
  if (envelope?.statusCode === 429) return envelope.message;
  return "Could not send a new link. Try again shortly.";
}
