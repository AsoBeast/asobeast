export class TimedOutError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TimedOutError';
  }
}

export function withTimeout<T>(
  work: Promise<T>,
  ms: number,
  message = `no answer in ${ms} ms`,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimedOutError(message)), ms);
    timer.unref();
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}
