import { getHeapStatistics } from 'node:v8';
import type { Job } from 'bullmq';

const MB = 1024 * 1024;
const NEAR_LIMIT = 0.75;

export interface HeapUse {
  usedBytes: number;
  limitBytes: number;
}

export interface HeapReport {
  level: 'debug' | 'warn';
  message: string;
}

export function heapNow(): HeapUse {
  const { used_heap_size, heap_size_limit } = getHeapStatistics();
  return { usedBytes: used_heap_size, limitBytes: heap_size_limit };
}

export function heapReport(
  { name, id }: Pick<Job, 'name' | 'id'>,
  tookMs: number,
  { usedBytes, limitBytes }: HeapUse,
): HeapReport {
  return {
    level: usedBytes > limitBytes * NEAR_LIMIT ? 'warn' : 'debug',
    message: `${name} #${id} took ${tookMs}ms, heap ${Math.round(usedBytes / MB)} of ${Math.round(limitBytes / MB)} MB`,
  };
}
