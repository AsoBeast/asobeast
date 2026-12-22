import type { AuthUser } from "@asobeast/shared";

export const CONFIRM_POLL_MS = 5_000;

export const CONFIRM_POLL_ANSWERS = 360;

interface ViewerReadState {
  data: Pick<AuthUser, "entryStep"> | undefined;
  dataUpdateCount: number;
  errorUpdateCount: number;
}

export function confirmEmailPollInterval({
  data,
  dataUpdateCount,
  errorUpdateCount,
}: ViewerReadState): number | false {
  if (data && data.entryStep !== "confirm-email") return false;
  return dataUpdateCount + errorUpdateCount < CONFIRM_POLL_ANSWERS
    ? CONFIRM_POLL_MS
    : false;
}
