import { EventEmitter } from 'node:events';
import type { Response } from 'express';
import { settledSignal } from './settled-signal';

const responseOf = (closed = false) =>
  Object.assign(new EventEmitter(), { closed }) as unknown as Response;

describe('settledSignal', () => {
  it.each(['finish', 'close'])('settles on %s', (event) => {
    const response = responseOf();
    const settled = settledSignal(response);
    expect(settled.aborted).toBe(false);

    response.emit(event);

    expect(settled.aborted).toBe(true);
  });

  it('is settled for a response that closed before', () => {
    expect(settledSignal(responseOf(true)).aborted).toBe(true);
  });
});
