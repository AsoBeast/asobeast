import { Prisma, ProxyOutcome, ProxyTier, Store } from '@prisma/client';
import { Dispatcher } from 'undici';
import { ImplausibleResultError, StoreRequestError } from '../errors';
import { storeDeadline, withinStoreDeadline } from '../store-deadline';
import { currentMeter } from './egress';
import { ProxyEgress } from './proxy-egress.service';
import {
  HealthObservation,
  ProxyHealthTracker,
  TUNNEL_REFUSAL_COOLDOWN_MS,
} from './proxy-health.service';
import { ProxyLedger } from './proxy-ledger.service';
import { ProxyPoolMaintenance } from './proxy-pool.maintenance';
import { ProxyPoolConfig } from './proxy-pool.config';
import {
  LeasePacing,
  ProxyLease,
  ProxyPool,
  ProxyPoolUnavailableError,
} from './proxy-pool.service';
import { ProxyTunnelRefusedError } from './proxy-tunnel';
import { ResidentialFallback } from './residential-fallback.service';

const MIN_INTERVAL_MS = 4_000;

describe('ProxyEgress', () => {
  const acquire = jest.fn<
    Promise<ProxyLease | null>,
    [Store, string?, boolean?]
  >();
  const release = jest.fn<Promise<void>, [string, Store, LeasePacing]>();
  const record = jest.fn<Promise<void>, [string, Store, HealthObservation]>();
  const charge = jest.fn<Promise<void>, [ProxyTier, number?]>();
  const leaseFrom = (leasedAt = new Date()): ProxyLease => ({
    endpointId: 'e1',
    dispatcher: {} as Dispatcher,
    leasedAt,
  });

  const claim = jest.fn<Promise<Dispatcher | null>, []>();
  const admit = jest.fn<Promise<void>, []>();
  const ensureInitialized = jest.fn<Promise<void>, []>();

  const egress = new ProxyEgress(
    { acquire, release } as unknown as ProxyPool,
    {
      enabled: true,
      minIntervalMs: MIN_INTERVAL_MS,
    } as unknown as ProxyPoolConfig,
    { record } as unknown as ProxyHealthTracker,
    { claim, admit } as unknown as ResidentialFallback,
    { record: charge } as unknown as ProxyLedger,
    { ensureInitialized } as unknown as ProxyPoolMaintenance,
  );

  const observationOf = (call = 0): HealthObservation =>
    record.mock.calls[call][2];

  const refusedSubrequests = (count: number) => () => {
    const meter = currentMeter();
    for (let n = 0; n < count; n++) {
      meter?.observe();
      meter?.settle();
      meter?.refuse(new Error('HTTP 403'));
    }
    return Promise.resolve('partial');
  };

  const okSubrequests = (count: number) => () => {
    const meter = currentMeter();
    for (let n = 0; n < count; n++) meter?.observe();
    meter?.settle();
    return Promise.resolve('ok');
  };

  beforeEach(() => {
    acquire.mockReset().mockImplementation(() => Promise.resolve(leaseFrom()));
    release.mockReset().mockResolvedValue(undefined);
    record.mockReset().mockResolvedValue(undefined);
    charge.mockReset().mockResolvedValue(undefined);
    claim.mockReset().mockResolvedValue(null);
    admit.mockReset().mockResolvedValue(undefined);
    ensureInitialized.mockReset().mockResolvedValue(undefined);
  });

  it('initializes the pool before asking it for an endpoint', async () => {
    const order: string[] = [];
    ensureInitialized.mockImplementation(() => {
      order.push('initialize');
      return Promise.resolve();
    });
    acquire.mockImplementation(() => {
      order.push('acquire');
      return Promise.resolve(leaseFrom());
    });

    await egress.through(Store.APP_STORE, 'us', () => Promise.resolve('done'));

    expect(order).toEqual(['initialize', 'acquire']);
  });

  it('waits for a local endpoint unless the route says otherwise', async () => {
    await egress.through(Store.GOOGLE_PLAY, 'de', () => Promise.resolve('job'));
    await egress.through(
      Store.GOOGLE_PLAY,
      'de',
      () => Promise.resolve('ask'),
      {
        waitForLocal: false,
      },
    );

    expect(acquire.mock.calls).toEqual([
      [Store.GOOGLE_PLAY, 'de', true],
      [Store.GOOGLE_PLAY, 'de', false],
    ]);
  });

  it('keeps the result of a job whose ledger write failed afterwards', async () => {
    charge.mockRejectedValue(new Error('ledger unavailable'));
    const work = jest.fn(okSubrequests(3));

    await expect(egress.through(Store.GOOGLE_PLAY, 'us', work)).resolves.toBe(
      'ok',
    );

    expect(work).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
    expect(charge).toHaveBeenCalledTimes(1);
    expect(observationOf().outcome).toBe(ProxyOutcome.SUCCESS);
  });

  it('runs the work untouched when the pool hands out no endpoint', async () => {
    acquire.mockResolvedValue(null);

    await expect(
      egress.through(Store.APP_STORE, 'us', () => Promise.resolve('done')),
    ).resolves.toBe('done');

    expect(record).not.toHaveBeenCalled();
    expect(charge).not.toHaveBeenCalled();
  });

  it('keeps one endpoint for the whole job when calls nest', async () => {
    await egress.through(Store.APP_STORE, 'us', () =>
      egress.through(Store.APP_STORE, 'us', () => Promise.resolve('inner')),
    );

    expect(acquire).toHaveBeenCalledTimes(1);
    expect(record).toHaveBeenCalledTimes(1);
  });

  it('credits the endpoint that carried a successful job', async () => {
    await egress.through(Store.APP_STORE, 'us', () => Promise.resolve('ok'));

    expect(record).toHaveBeenCalledWith(
      'e1',
      Store.APP_STORE,
      expect.objectContaining({
        outcome: ProxyOutcome.SUCCESS,
        successes: 1,
        failures: 0,
      }),
    );
  });

  it('charges the ledger every outbound request the job actually made', async () => {
    await egress.through(Store.GOOGLE_PLAY, 'us', okSubrequests(17));

    expect(charge).toHaveBeenCalledWith(ProxyTier.DATACENTER, 17);
    expect(observationOf().successes).toBe(17);
  });

  it('paces the endpoint for every request the job made', async () => {
    const before = Date.now();

    await egress.through(Store.GOOGLE_PLAY, 'us', okSubrequests(8));

    const until = observationOf().pacing?.until.getTime() ?? 0;
    expect(until).toBeGreaterThanOrEqual(before + 8 * MIN_INTERVAL_MS);
  });

  it('measures the pacing from the moment the lease began', async () => {
    const leasedAt = new Date(Date.now() - 10_000);
    acquire.mockResolvedValue(leaseFrom(leasedAt));

    await egress.through(Store.GOOGLE_PLAY, 'us', okSubrequests(8));

    expect(observationOf().pacing).toEqual({
      leasedAt,
      until: new Date(leasedAt.getTime() + 8 * MIN_INTERVAL_MS),
    });
  });

  it('spaces the next lease one interval after a slow job that outran its pacing', async () => {
    acquire.mockResolvedValue(leaseFrom(new Date(Date.now() - 600_000)));
    const before = Date.now();

    await egress.through(Store.GOOGLE_PLAY, 'us', okSubrequests(8));

    const until = observationOf().pacing?.until.getTime() ?? 0;
    expect(until).toBeGreaterThanOrEqual(before + MIN_INTERVAL_MS);
    expect(until).toBeLessThanOrEqual(Date.now() + MIN_INTERVAL_MS);
  });

  it('keeps the endpoint one interval after a single request that started late', async () => {
    acquire.mockResolvedValue(leaseFrom(new Date(Date.now() - 600_000)));
    const before = Date.now();

    await egress.through(Store.APP_STORE, 'us', okSubrequests(1));

    const until = observationOf().pacing?.until.getTime() ?? 0;
    expect(until).toBeGreaterThanOrEqual(before + MIN_INTERVAL_MS);
    expect(until).toBeLessThanOrEqual(Date.now() + MIN_INTERVAL_MS);
  });

  it('frees a job that made no request once its claim interval passed', async () => {
    const leasedAt = new Date();
    acquire.mockResolvedValue(leaseFrom(leasedAt));

    await egress.through(Store.APP_STORE, 'us', () => Promise.resolve('none'));

    expect(observationOf().pacing?.until).toEqual(
      new Date(leasedAt.getTime() + MIN_INTERVAL_MS),
    );
  });

  it('blames the endpoint for subrequests the job swallowed', async () => {
    await expect(
      egress.through(Store.GOOGLE_PLAY, 'us', async () => {
        const meter = currentMeter();
        meter?.observe();
        meter?.settle();
        meter?.observe();
        meter?.settle();
        meter?.refuse(new Error('Request failed with status 403'));
        return Promise.resolve('partial');
      }),
    ).resolves.toBe('partial');

    expect(record).toHaveBeenCalledWith(
      'e1',
      Store.GOOGLE_PLAY,
      expect.objectContaining({
        outcome: ProxyOutcome.BLOCKED,
        successes: 1,
        failures: 1,
      }),
    );
  });

  it('never counts more failures than the requests it observed', async () => {
    await expect(
      egress.through(Store.GOOGLE_PLAY, 'us', refusedSubrequests(3)),
    ).resolves.toBe('partial');

    const observation = observationOf();
    expect(observation.failures).toBe(3);
    expect(observation.successes).toBe(0);
  });

  it('blames the endpoint that carried a blocked job and rethrows', async () => {
    const blocked = new StoreRequestError(
      Store.GOOGLE_PLAY,
      'search',
      'Request failed with status 403',
    );

    await expect(
      egress.through(Store.GOOGLE_PLAY, 'us', () => Promise.reject(blocked)),
    ).rejects.toBe(blocked);

    expect(record).toHaveBeenCalledWith(
      'e1',
      Store.GOOGLE_PLAY,
      expect.objectContaining({ outcome: ProxyOutcome.BLOCKED }),
    );
  });

  it('records one silent outcome and one residential retry for an implausible review feed', async () => {
    const implausible = new ImplausibleResultError(
      Store.APP_STORE,
      'the review feed for 123 came back empty',
    );

    await expect(
      egress.through(Store.APP_STORE, 'us', () => Promise.reject(implausible)),
    ).rejects.toBe(implausible);

    expect(record).toHaveBeenCalledTimes(1);
    expect(observationOf()).toEqual(
      expect.objectContaining({ outcome: ProxyOutcome.SILENT }),
    );
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it('retries a blocked request on residential egress once', async () => {
    claim.mockResolvedValue({} as Dispatcher);
    const work = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(
        new StoreRequestError(
          Store.APP_STORE,
          'reviews',
          'Request failed with status 403',
        ),
      )
      .mockResolvedValue('recovered');

    await expect(egress.through(Store.APP_STORE, 'us', work)).resolves.toBe(
      'recovered',
    );

    expect(work).toHaveBeenCalledTimes(2);
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it('surfaces the block when residential spend is capped out', async () => {
    const blocked = new StoreRequestError(
      Store.APP_STORE,
      'reviews',
      'Request failed with status 403',
    );

    await expect(
      egress.through(Store.APP_STORE, 'us', () => Promise.reject(blocked)),
    ).rejects.toBe(blocked);

    expect(claim).toHaveBeenCalledTimes(1);
  });

  it('never reaches for residential over a dropped connection', async () => {
    const transport = new StoreRequestError(
      Store.APP_STORE,
      'search',
      'socket hang up',
    );

    await expect(
      egress.through(Store.APP_STORE, 'us', () => Promise.reject(transport)),
    ).rejects.toBe(transport);

    expect(claim).not.toHaveBeenCalled();
  });

  describe('a tunnel the proxy refuses', () => {
    const refusedFetch = (status: number) =>
      new TypeError('fetch failed', {
        cause: new ProxyTunnelRefusedError(status),
      });

    const refusedRequest = (
      status: number,
      store: Store = Store.APP_STORE,
      message = 'fetch failed',
    ) =>
      new StoreRequestError(store, 'search', message, {
        cause: refusedFetch(status),
      });

    const failingWith =
      (thrown: Error, ...refused: number[]) =>
      () => {
        const meter = currentMeter();
        for (const status of refused) {
          meter?.observe();
          meter?.refuse(refusedFetch(status));
        }
        meter?.observe();
        meter?.settle();
        return Promise.reject(thrown);
      };

    const refusedJob = (status: number, thrown = refusedRequest(status)) =>
      failingWith(thrown, status);

    it.each([402, 407, 403, 503])(
      'never reaches for residential over a %s',
      async (status) => {
        claim.mockResolvedValue({} as Dispatcher);

        await expect(
          egress.through(Store.APP_STORE, 'us', refusedJob(status)),
        ).rejects.toThrow();

        expect(claim).not.toHaveBeenCalled();
      },
    );

    it('records the status the proxy refused with as a transport failure', async () => {
      await expect(
        egress.through(Store.APP_STORE, 'us', refusedJob(402)),
      ).rejects.toThrow();

      expect(observationOf()).toMatchObject({
        outcome: ProxyOutcome.TRANSPORT,
        refusedStatus: 402,
      });
    });

    it.each([402, 407])(
      'puts queued work back for the cooldown instead of failing it on a %s',
      async (status) => {
        const thrown = refusedRequest(status);
        const failure: unknown = await egress
          .through(Store.APP_STORE, 'us', refusedJob(status, thrown))
          .catch((error: unknown) => error);

        expect(failure).toBeInstanceOf(ProxyPoolUnavailableError);
        expect(failure).toMatchObject({
          retryInMs: TUNNEL_REFUSAL_COOLDOWN_MS,
          message: expect.stringContaining(`HTTP ${status}`) as unknown,
          cause: thrown,
        });
      },
    );

    it('never reads a block into a refused play request whose address names one', async () => {
      claim.mockResolvedValue({} as Dispatcher);
      const thrown = refusedRequest(
        407,
        Store.GOOGLE_PLAY,
        'HttpError: Network request to https://play.google.com/store/search?q=consent+manager&c=apps failed',
      );

      await expect(
        withinStoreDeadline(
          () =>
            egress.through(Store.GOOGLE_PLAY, 'us', refusedJob(407, thrown)),
          60_000,
        ),
      ).rejects.toBe(thrown);

      expect(claim).not.toHaveBeenCalled();
      expect(observationOf()).toMatchObject({
        outcome: ProxyOutcome.TRANSPORT,
        refusedStatus: 407,
      });
    });

    it('judges a lease by its refusal when an answered failure after it names a block in its address', async () => {
      const answered = new StoreRequestError(
        Store.GOOGLE_PLAY,
        'search',
        'HttpError: Request to https://play.google.com/store/search?q=forbidden&c=apps failed with status 500',
      );

      await expect(
        egress.through(Store.GOOGLE_PLAY, 'us', failingWith(answered, 407)),
      ).rejects.toBe(answered);

      expect(observationOf()).toMatchObject({
        outcome: ProxyOutcome.TRANSPORT,
        refusedStatus: 407,
      });
    });

    it('keeps the outcome of a failure that came after a refusal the work got past', async () => {
      claim.mockResolvedValue({} as Dispatcher);
      const implausible = new ImplausibleResultError(
        Store.APP_STORE,
        'no rows',
      );
      const work = jest
        .fn<Promise<string>, []>()
        .mockImplementationOnce(failingWith(implausible, 402))
        .mockResolvedValue('via residential');

      await expect(egress.through(Store.APP_STORE, 'us', work)).resolves.toBe(
        'via residential',
      );

      expect(observationOf()).toMatchObject({ outcome: ProxyOutcome.SILENT });
      expect(claim).toHaveBeenCalledTimes(1);
    });

    it('keeps a parse failure that came after a refusal the work got past', async () => {
      const parse = new Error('Cannot read properties of undefined');

      await expect(
        egress.through(Store.APP_STORE, 'us', failingWith(parse, 407)),
      ).rejects.toBe(parse);
    });

    it('keeps a connection failure that came after a refusal the work got past', async () => {
      const reset = new StoreRequestError(
        Store.APP_STORE,
        'search',
        'read ECONNRESET',
      );

      await expect(
        egress.through(Store.APP_STORE, 'us', failingWith(reset, 402)),
      ).rejects.toBe(reset);

      expect(observationOf()).toMatchObject({
        outcome: ProxyOutcome.TRANSPORT,
      });
      expect(observationOf().refusedStatus).toBeUndefined();
    });

    const swallowing =
      (end: () => Promise<string>, ...failures: Error[]) =>
      () => {
        const meter = currentMeter();
        for (const failure of failures) {
          meter?.observe();
          meter?.refuse(failure);
        }
        meter?.settle();
        return end();
      };

    it.each([
      ['resolves', () => Promise.resolve('answered')],
      [
        'rejects with a parse failure',
        () => Promise.reject(new Error('Cannot read properties of undefined')),
      ],
    ])(
      'carries a refusal the work swallowed when it %s',
      async (_label, end) => {
        await egress
          .through(
            Store.APP_STORE,
            'us',
            swallowing(end, refusedFetch(503), refusedFetch(407)),
          )
          .catch(() => undefined);

        expect(observationOf()).toMatchObject({
          outcome: ProxyOutcome.TRANSPORT,
          refusedStatus: 407,
        });
      },
    );

    it('lets a block beside a swallowed refusal escalate as a block', async () => {
      await egress.through(
        Store.APP_STORE,
        'us',
        swallowing(
          () => Promise.resolve('answered'),
          refusedFetch(402),
          new Error('HTTP 403'),
        ),
      );

      expect(observationOf()).toMatchObject({
        outcome: ProxyOutcome.BLOCKED,
      });
      expect(observationOf().refusedStatus).toBeUndefined();
    });

    it('never calls a lease with other transport failures a pure refusal', async () => {
      await egress.through(
        Store.APP_STORE,
        'us',
        swallowing(
          () => Promise.resolve('answered'),
          refusedFetch(402),
          new Error('socket hang up'),
        ),
      );

      expect(observationOf()).toMatchObject({
        outcome: ProxyOutcome.TRANSPORT,
      });
      expect(observationOf().refusedStatus).toBeUndefined();
    });

    it('never calls a refusal that ended the work pure after another transport failure', async () => {
      await egress
        .through(
          Store.APP_STORE,
          'us',
          swallowing(
            () => Promise.reject(refusedRequest(407)),
            new Error('socket hang up'),
            refusedFetch(407),
          ),
        )
        .catch(() => undefined);

      expect(observationOf()).toMatchObject({
        outcome: ProxyOutcome.TRANSPORT,
      });
      expect(observationOf().refusedStatus).toBeUndefined();
    });

    it('never puts queued work back for a refusal it swallowed before a parse failure', async () => {
      const parse = new Error('Cannot read properties of undefined');

      await expect(
        egress.through(
          Store.APP_STORE,
          'us',
          swallowing(() => Promise.reject(parse), refusedFetch(402)),
        ),
      ).rejects.toBe(parse);
    });

    it('takes the status of the refusal that ended the work', async () => {
      await expect(
        egress.through(
          Store.APP_STORE,
          'us',
          failingWith(refusedRequest(402), 503, 402),
        ),
      ).rejects.toThrow();

      expect(observationOf()).toMatchObject({ refusedStatus: 402 });
    });

    it('keeps the store failure of a refused request someone waits for', async () => {
      const thrown = refusedRequest(402);

      await expect(
        withinStoreDeadline(
          () => egress.through(Store.APP_STORE, 'us', refusedJob(402, thrown)),
          60_000,
        ),
      ).rejects.toBe(thrown);
    });

    it.each([403, 503])(
      'keeps the store failure of queued work the proxy refused with %s',
      async (status) => {
        const thrown = refusedRequest(status);

        await expect(
          egress.through(Store.APP_STORE, 'us', refusedJob(status, thrown)),
        ).rejects.toBe(thrown);
      },
    );
  });

  it('rethrows the failure of the job when its outcome cannot be recorded', async () => {
    const parse = new Error('app not found');
    release.mockRejectedValue(new Error('database restarting'));

    await expect(
      egress.through(Store.APP_STORE, 'us', () => Promise.reject(parse)),
    ).rejects.toBe(parse);
  });

  it('still retries a blocked job on residential egress when its outcome cannot be recorded', async () => {
    const blocked = new StoreRequestError(
      Store.APP_STORE,
      'search',
      'HTTP 403 forbidden',
    );
    record.mockRejectedValue(new Error('database restarting'));
    claim.mockResolvedValue({} as Dispatcher);
    const work = jest
      .fn<Promise<string>, []>()
      .mockRejectedValueOnce(blocked)
      .mockResolvedValue('via residential');

    await expect(egress.through(Store.APP_STORE, 'us', work)).resolves.toBe(
      'via residential',
    );
    expect(claim).toHaveBeenCalledTimes(1);
  });

  it('never cools an endpoint down for a database timeout inside the job', async () => {
    const expired = new Prisma.PrismaClientKnownRequestError(
      'Transaction API error: A query cannot be executed on an expired transaction. The timeout for this transaction was 20000 ms',
      { code: 'P2028', clientVersion: '7.10.1' },
    );

    await expect(
      egress.through(Store.GOOGLE_PLAY, 'us', () => Promise.reject(expired)),
    ).rejects.toBe(expired);

    expect(record).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('leaves health alone when the failure was not about the network', async () => {
    const domain = new Error('app not found');

    await expect(
      egress.through(Store.APP_STORE, 'us', () => Promise.reject(domain)),
    ).rejects.toBe(domain);

    expect(record).not.toHaveBeenCalled();
    expect(charge).toHaveBeenCalledWith(ProxyTier.DATACENTER, 1);
  });

  it('releases and paces the endpoint of a job that failed for another reason', async () => {
    const leasedAt = new Date();
    acquire.mockResolvedValue(leaseFrom(leasedAt));
    const parse = new StoreRequestError(
      Store.GOOGLE_PLAY,
      'search',
      'ParseError: search root: required script root missing',
    );

    await expect(
      egress.through(Store.GOOGLE_PLAY, 'us', () => {
        const meter = currentMeter();
        for (let n = 0; n < 5; n++) meter?.observe();
        meter?.settle();
        return Promise.reject(parse);
      }),
    ).rejects.toBe(parse);

    expect(record).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledWith('e1', Store.GOOGLE_PLAY, {
      leasedAt,
      until: new Date(leasedAt.getTime() + 5 * MIN_INTERVAL_MS),
    });
  });

  it('never holds a passed on demand deadline against the endpoint', async () => {
    const failure = await withinStoreDeadline(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return egress
        .through(Store.APP_STORE, 'us', () => {
          const meter = currentMeter();
          meter?.observe();
          meter?.settle();
          meter?.refuse(storeDeadline().signal?.reason);
          return Promise.reject(
            new StoreRequestError(
              Store.APP_STORE,
              'getApp',
              'The operation was aborted due to timeout',
            ),
          );
        })
        .catch((error: unknown) => error);
    }, 20);

    expect(failure).toBeInstanceOf(StoreRequestError);
    expect(record).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
    expect(charge).toHaveBeenCalledWith(ProxyTier.DATACENTER, 1);
  });
});
