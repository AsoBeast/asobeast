const REFUSED_WRITE = /\b(OOM|READONLY|MISCONF|NOREPLICAS) /;
const WRITE_PROBE_SECONDS = 60;

export const WRITE_PROBE_KEY = 'asobeast:write-probe';

export interface WriteProbe {
  set(
    key: string,
    value: string,
    unit: 'EX',
    seconds: number,
  ): Promise<unknown>;
}

export const refusedWriteOf = (error: unknown): string | undefined =>
  error instanceof Error ? REFUSED_WRITE.exec(error.message)?.[1] : undefined;

export const probeWrite = (client: WriteProbe): Promise<unknown> =>
  client.set(WRITE_PROBE_KEY, '1', 'EX', WRITE_PROBE_SECONDS);
