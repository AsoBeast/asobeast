import { setTimeout as sleep } from 'node:timers/promises';
import { probeWhile } from './request-probe';

describe('probeWhile', () => {
  it('answers the work with the slowest probe and the heap in use', async () => {
    const waits = [5, 60, 5];
    const [answer, reading] = await probeWhile(
      {
        ask: async () => {
          await sleep(waits.shift() ?? 0);
          return 200;
        },
        everyMs: 5,
      },
      async () => {
        await sleep(150);
        return 'done';
      },
    );

    expect(answer).toBe('done');
    expect(reading.probes).toBeGreaterThanOrEqual(3);
    expect(reading.failedProbes).toBe(0);
    expect(reading.worstProbeMs).toBeGreaterThanOrEqual(55);
    expect(reading.peakHeapMb).toBeGreaterThan(0);
  });

  it('counts an answer outside 200 and a refused request as failed', async () => {
    const answers = [503, null];
    const [, reading] = await probeWhile(
      {
        ask: () => {
          const status = answers.shift();
          return status === null
            ? Promise.reject(new Error('socket hang up'))
            : Promise.resolve(status ?? 200);
        },
        everyMs: 1,
      },
      () => sleep(50),
    );

    expect(reading.failedProbes).toBe(2);
    expect(reading.probes).toBeGreaterThan(2);
  });

  it('counts a request still waiting when the work ends', async () => {
    const waits = [80];
    const [, reading] = await probeWhile(
      {
        ask: async () => {
          await sleep(waits.shift() ?? 0);
          return 200;
        },
        everyMs: 1,
      },
      () => sleep(5),
    );

    expect(reading.worstProbeMs).toBeGreaterThanOrEqual(75);
  });

  it.each(['between two probes', 'at the end of the work'])(
    'counts the time the process answered nobody %s',
    async (moment) => {
      const [, reading] = await probeWhile(
        { ask: () => Promise.resolve(200), everyMs: 30 },
        async () => {
          await sleep(5);
          const stalledUntil = performance.now() + 150;
          while (performance.now() < stalledUntil);
          if (moment === 'between two probes') await sleep(60);
        },
      );

      expect(reading.worstProbeMs).toBeGreaterThanOrEqual(100);
    },
  );

  describe('on a set clock', () => {
    afterEach(() => jest.restoreAllMocks());

    const readingAt = async (...clock: number[]) => {
      const last = clock.at(-1) ?? 0;
      jest
        .spyOn(performance, 'now')
        .mockImplementation(() => clock.shift() ?? last);
      const [, reading] = await probeWhile(
        { ask: () => Promise.resolve(200), everyMs: 1 },
        () => Promise.resolve(),
      );
      return reading;
    };

    it('never rounds a request over the limit down to it', async () => {
      const reading = await readingAt(0, 1000.4);

      expect(reading.worstProbeMs).toBe(1001);
    });

    it('counts a stall that starts right after an answer', async () => {
      const reading = await readingAt(0, 10, 1500);

      expect(reading.worstProbeMs).toBe(1489);
    });
  });

  it('stops probing and rethrows when the work fails', async () => {
    let asked = 0;
    await expect(
      probeWhile(
        {
          ask: () => {
            asked += 1;
            return Promise.resolve(200);
          },
          everyMs: 1,
        },
        () => Promise.reject(new Error('work failed')),
      ),
    ).rejects.toThrow('work failed');
    const askedAtTheEnd = asked;
    await sleep(20);
    expect(asked).toBe(askedAtTheEnd);
  });
});
