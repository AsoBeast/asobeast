import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ApiCounter {
  requests: number;
  bytes: number;
  paths: Record<string, number>;
}

type Chunk = string | Buffer | Uint8Array | undefined;
type Next = () => void;

const COUNTER_PATH = '/__bench/counter';
const RESET_PATH = '/__bench/counter/reset';

function emptyCounter(): ApiCounter {
  return { requests: 0, bytes: 0, paths: {} };
}

function byteLength(chunk: Chunk): number {
  if (chunk === undefined) return 0;
  return typeof chunk === 'string'
    ? Buffer.byteLength(chunk)
    : chunk.byteLength;
}

export function requestCounter() {
  let counter = emptyCounter();

  function measure(path: string, response: ServerResponse): void {
    const sample = counter;
    sample.requests += 1;
    sample.paths[path] = (sample.paths[path] ?? 0) + 1;
    const write = response.write.bind(response);
    const end = response.end.bind(response);
    response.write = ((chunk: Chunk, ...rest: unknown[]) => {
      sample.bytes += byteLength(chunk);
      return write(chunk, ...(rest as []));
    }) as typeof response.write;
    response.end = ((chunk?: Chunk, ...rest: unknown[]) => {
      if (typeof chunk !== 'function') sample.bytes += byteLength(chunk);
      return end(chunk as never, ...(rest as []));
    }) as typeof response.end;
  }

  function middleware(
    request: IncomingMessage,
    response: ServerResponse,
    next: Next,
  ): void {
    const path = (request.url ?? '/').split('?')[0];
    if (request.method === 'GET' && path === COUNTER_PATH) {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(counter));
      return;
    }
    if (request.method === 'POST' && path === RESET_PATH) {
      counter = emptyCounter();
      response.statusCode = 204;
      response.end();
      return;
    }
    measure(path, response);
    next();
  }

  return { middleware, read: (): ApiCounter => counter };
}
