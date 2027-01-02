import { Queue } from 'bullmq';
import { QUEUES } from '../../dist/jobs/jobs.types.js';

const connection = {
  host: process.env.REDIS_HOST,
  port: Number(process.env.REDIS_PORT),
  db: Number(process.env.REDIS_DB),
  retryStrategy: () => null,
  commandTimeout: 10_000,
};

await Promise.all(
  Object.values(QUEUES).map(async (name) => {
    const queue = new Queue(name, { connection });
    await queue.pause();
    await queue.close();
  }),
);
