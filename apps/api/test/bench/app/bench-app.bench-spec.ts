import { getQueueToken } from '@nestjs/bullmq';
import type { AppListItem, AuthUser } from '@asobeast/shared';
import type { Queue } from 'bullmq';
import { Client } from 'pg';
import { QUEUES } from '../../../src/jobs/jobs.types';
import { assertBenchDatabase } from '../bench-database';
import { personaEmail } from '../dataset/personas';
import { seedDataset } from '../dataset/seed-dataset';
import { type BenchApp, personaAgent, startBenchApp } from './bench-app';

const url = assertBenchDatabase(process.env.DATABASE_URL);

describe('bench app at S', () => {
  jest.setTimeout(600_000);
  let bench: BenchApp;

  beforeAll(async () => {
    await seedDataset(url, 'S', 'fresh', { log: () => undefined });
    bench = await startBenchApp();
  });

  afterAll(() => bench?.close());

  it('signs both personas in', async () => {
    for (const persona of ['operator', 'typical'] as const) {
      const agent = await personaAgent(bench, persona);
      const me = await agent.get('/auth/me').expect(200);
      expect((me.body as AuthUser).email).toBe(personaEmail(persona));
    }
  });

  it('keeps every queue paused and adds no job after boot', async () => {
    await new Promise((resolve) => setTimeout(resolve, 5_000));
    for (const name of Object.values(QUEUES)) {
      const queue = bench.app.get<Queue>(getQueueToken(name), {
        strict: false,
      });
      expect({ name, paused: await queue.isPaused() }).toEqual({
        name,
        paused: true,
      });
      const counts = await queue.getJobCounts('wait', 'prioritized', 'active');
      expect({
        name,
        jobs: Object.values(counts).reduce((a, b) => a + b, 0),
      }).toEqual({ name, jobs: 0 });
    }
  });

  it('reaches the database through the url a later boot names', async () => {
    const probe = new URL(url);
    probe.searchParams.set('application_name', 'bench-probe');
    const second = await startBenchApp({ databaseUrl: probe.toString() });
    const observer = new Client({ connectionString: url });
    try {
      await observer.connect();
      try {
        await (await personaAgent(second, 'operator')).get('/apps').expect(200);
        const { rows } = await observer.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = 'bench-probe'`,
        );
        expect(rows[0].n).toBeGreaterThan(0);
      } finally {
        await observer.end();
      }
    } finally {
      await second.close();
    }
  });

  it('never reaches a store', async () => {
    const agent = await personaAgent(bench, 'operator');
    const answer = await agent.get(
      '/store/search?q=bench&store=APP_STORE&country=us',
    );
    expect(answer.status).toBeGreaterThanOrEqual(400);
  });

  it('serves a read as the operator through row level security', async () => {
    const agent = await personaAgent(bench, 'operator');
    const apps = await agent.get('/apps').expect(200);
    const listed = apps.body as AppListItem[];
    expect(listed.length).toBeGreaterThan(0);
    expect(listed.every((app) => app.id.startsWith('bench-S-op-'))).toBe(true);
  });

  it('serves the typical persona only its own workspace', async () => {
    const agent = await personaAgent(bench, 'typical');
    const apps = await agent.get('/apps').expect(200);
    expect((apps.body as AppListItem[]).map((app) => app.id)).toEqual([
      'bench-S-0-a0',
    ]);
  });
});
