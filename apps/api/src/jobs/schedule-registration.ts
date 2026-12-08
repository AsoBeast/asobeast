export const REGISTRATION_RETRY_MS = 30_000;
export const SCHEDULE_RECHECK_MS = 10 * 60_000;

export interface Closable {
  readonly closing: Promise<void> | undefined;
}

export interface Recheck {
  run: () => Promise<void>;
  signal: AbortSignal;
}

const elapse = (ms: number, signal?: AbortSignal) =>
  new Promise<boolean>((resolve) => {
    const stop = () => {
      clearTimeout(timer);
      resolve(false);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', stop);
      resolve(true);
    }, ms).unref();
    signal?.addEventListener('abort', stop, { once: true });
  });

const asError = (error: unknown): Error =>
  error instanceof Error ? error : new Error(String(error));

async function registerUntilDone(
  queue: Closable,
  register: () => Promise<void>,
  report: (error: Error) => void,
): Promise<void> {
  while (!queue.closing) {
    try {
      await register();
      return;
    } catch (error) {
      report(asError(error));
      await elapse(REGISTRATION_RETRY_MS);
    }
  }
}

async function recheckUntilStopped(
  queue: Closable,
  { run, signal }: Recheck,
  report: (error: Error) => void,
): Promise<void> {
  while (!queue.closing && !signal.aborted) {
    const waited = await elapse(SCHEDULE_RECHECK_MS, signal);
    if (!waited || queue.closing) return;
    try {
      await run();
    } catch (error) {
      report(asError(error));
    }
  }
}

export function registerInBackground(
  queue: Closable,
  register: () => Promise<void>,
  report: (error: Error) => void,
  recheck?: Recheck,
): Promise<void> {
  const registered = registerUntilDone(queue, register, report);
  if (recheck) {
    void registered.then(() => recheckUntilStopped(queue, recheck, report));
  }
  return registered;
}
