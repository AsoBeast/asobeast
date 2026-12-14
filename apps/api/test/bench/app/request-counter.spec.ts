import { EventEmitter } from 'node:events';
import { requestCounter } from './request-counter';

class FakeResponse extends EventEmitter {
  body = '';
  headers: Record<string, string> = {};
  statusCode = 200;
  write(chunk: string | Buffer): boolean {
    this.body += chunk.toString();
    return true;
  }
  end(chunk?: string | Buffer): this {
    if (chunk) this.body += chunk.toString();
    return this;
  }
  setHeader(name: string, value: string): void {
    this.headers[name] = value;
  }
}

function send(
  counter: ReturnType<typeof requestCounter>,
  method: string,
  url: string,
  chunks: string[] = [],
): { response: FakeResponse; passed: boolean } {
  const response = new FakeResponse();
  let passed = false;
  counter.middleware({ method, url } as never, response as never, () => {
    passed = true;
    for (const chunk of chunks.slice(0, -1)) response.write(chunk);
    response.end(chunks.at(-1));
  });
  return { response, passed };
}

describe('requestCounter', () => {
  it('counts each request by path, without its query, and the bytes it answered', () => {
    const counter = requestCounter();
    send(counter, 'GET', '/apps?x=1', ['ab', 'cde']);
    send(counter, 'GET', '/apps', ['f']);
    send(counter, 'GET', '/apps/a1/keywords', []);
    expect(counter.read()).toEqual({
      requests: 3,
      bytes: 6,
      paths: { '/apps': 2, '/apps/a1/keywords': 1 },
    });
  });

  it('answers the counter on GET /__bench/counter without counting itself', () => {
    const counter = requestCounter();
    send(counter, 'GET', '/apps', ['ab']);
    const { response, passed } = send(counter, 'GET', '/__bench/counter');
    expect(passed).toBe(false);
    expect(JSON.parse(response.body)).toEqual({
      requests: 1,
      bytes: 2,
      paths: { '/apps': 1 },
    });
  });

  it('keeps a response that ends after a reset in the sample that admitted it', () => {
    const counter = requestCounter();
    const response = new FakeResponse();
    counter.middleware(
      { method: 'GET', url: '/slow' } as never,
      response as never,
      () => undefined,
    );
    send(counter, 'POST', '/__bench/counter/reset');
    response.end('late');
    expect(counter.read()).toEqual({ requests: 0, bytes: 0, paths: {} });
  });

  it('zeroes on POST /__bench/counter/reset', () => {
    const counter = requestCounter();
    send(counter, 'GET', '/apps', ['ab']);
    const { response, passed } = send(
      counter,
      'POST',
      '/__bench/counter/reset',
    );
    expect(passed).toBe(false);
    expect(response.statusCode).toBe(204);
    expect(counter.read()).toEqual({ requests: 0, bytes: 0, paths: {} });
  });
});
