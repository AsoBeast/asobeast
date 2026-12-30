import { SetMetadata } from '@nestjs/common';

export const QUEUES_WORK_KEY = 'queuesWork';

export type QueuesWorkFor = (body: unknown) => boolean;

export const whenBodyHas =
  (field: string, value: unknown): QueuesWorkFor =>
  (body) =>
    typeof body === 'object' &&
    body !== null &&
    (body as Record<string, unknown>)[field] === value;

export const QueuesWork = (queuesWorkFor: QueuesWorkFor = () => true) =>
  SetMetadata(QUEUES_WORK_KEY, queuesWorkFor);
