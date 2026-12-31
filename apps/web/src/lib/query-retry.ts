import { answerOf } from "@/lib/api";
import { isLostRequest } from "@/lib/error-recovery";

const READ_RETRIES = 1;
const TURN_RETRIES = 10;
const MAX_DELAY_MS = 30_000;
const UNREACHED_STATUS = 502;
const BUSY_STATUS = 503;

function neverReachedApi(error: unknown): boolean {
  return (
    isLostRequest(error) || answerOf(error)?.statusCode === UNREACHED_STATUS
  );
}

export function refusedWithWait(error: unknown): boolean {
  const answer = answerOf(error);
  return (
    answer?.statusCode === BUSY_STATUS && answer.retryAfterSeconds !== null
  );
}

export function missedItsTurn(error: unknown): boolean {
  return refusedWithWait(error) && answerOf(error)?.notStarted === true;
}

export function retryOnce(failureCount: number, error: unknown): boolean {
  return (
    failureCount < READ_RETRIES &&
    (neverReachedApi(error) || refusedWithWait(error))
  );
}

export function retryMissedTurn(failureCount: number, error: unknown): boolean {
  return failureCount < TURN_RETRIES && missedItsTurn(error);
}

export function shouldRetry(failureCount: number, error: unknown): boolean {
  return retryMissedTurn(failureCount, error) || retryOnce(failureCount, error);
}

export function retryDelayFor(failureCount: number, error: unknown): number {
  const seconds = answerOf(error)?.retryAfterSeconds;
  if (seconds) return seconds * 1000;
  return Math.min(1000 * 2 ** failureCount, MAX_DELAY_MS);
}

const BUSY_RETRIES = 1;

const FEW_SECONDS = 10;

export function busyRetryNote(waitSeconds: number): string {
  const wait =
    waitSeconds > FEW_SECONDS
      ? `about ${waitSeconds} seconds`
      : "a few seconds";
  return `The server is busy. Trying again in ${wait}.`;
}

export const busyRetry = {
  retry: (failureCount: number, error: unknown): boolean =>
    refusedWithWait(error) && failureCount < BUSY_RETRIES,
  retryDelay: retryDelayFor,
} as const;

export function noteWhileBusy(
  mutation: {
    isPending: boolean;
    failureCount: number;
    failureReason: unknown;
  },
  note: string | null,
): string | null {
  const waitingOutBusyServer = mutation.isPending && mutation.failureCount > 0;
  return waitingOutBusyServer
    ? busyRetryNote(answerOf(mutation.failureReason)?.retryAfterSeconds ?? 0)
    : note;
}

export async function tryAgainIfBusy<T>(request: () => Promise<T>): Promise<T> {
  for (let failureCount = 0; ; failureCount += 1) {
    try {
      return await request();
    } catch (error) {
      if (!busyRetry.retry(failureCount, error)) throw error;
      const delay = busyRetry.retryDelay(failureCount, error);
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
}
