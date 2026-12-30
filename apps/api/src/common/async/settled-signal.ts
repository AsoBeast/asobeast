import type { Response } from 'express';

export function settledSignal(response: Response): AbortSignal {
  const settled = new AbortController();
  const settle = () => settled.abort();
  response.once('finish', settle);
  response.once('close', settle);
  if (response.closed) settle();
  return settled.signal;
}
