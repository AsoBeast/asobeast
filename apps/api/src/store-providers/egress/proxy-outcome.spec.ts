import { ProxyOutcome, Store } from '@prisma/client';
import {
  ImplausibleResultError,
  StoreAppNotFoundError,
  StoreRequestError,
} from '../errors';
import { outcomeOf } from './proxy-health.service';
import { classifyFailure, cooldownMs } from './proxy-outcome';
import {
  ProxyAccountRefusedError,
  ProxyPoolUnavailableError,
} from './proxy-pool.service';
import { ProxyTunnelRefusedError } from './proxy-tunnel';

describe('proxy failure classification', () => {
  it('separates a throttle from a block', () => {
    expect(classifyFailure('Request failed with status 429')).toBe(
      ProxyOutcome.RATE_LIMITED,
    );
    expect(classifyFailure('Request failed with status 403')).toBe(
      ProxyOutcome.BLOCKED,
    );
  });

  it('reads a consent interstitial and a captcha as a block', () => {
    expect(classifyFailure('captcha challenge presented')).toBe(
      ProxyOutcome.BLOCKED,
    );
    expect(classifyFailure('redirected to the consent page')).toBe(
      ProxyOutcome.BLOCKED,
    );
  });

  it('reads a broken connection as the proxy, not the store', () => {
    for (const message of [
      'connect ECONNREFUSED 10.0.0.1:8080',
      'socket hang up',
      'fetch failed',
      'UND_ERR_CONNECT_TIMEOUT',
      'terminated',
      'TypeError: terminated',
    ]) {
      expect(classifyFailure(message)).toBe(ProxyOutcome.TRANSPORT);
    }
  });

  it.each([500, 502, 503, 504])(
    'blames no proxy for a store that answered %i',
    (status) => {
      expect(
        classifyFailure(`Request failed with status ${status}`),
      ).toBeNull();
    },
  );

  it('leaves an unrecognised failure unattributed', () => {
    expect(classifyFailure('unexpected end of JSON input')).toBeNull();
  });

  it.each([
    'HttpError: Network request to https://play.google.com/store/apps/details?id=com.asobeast.qa.consent&hl=en&gl=us failed',
    'HttpError: Network request to https://play.google.com/store/apps/details?id=com.asobeast.qa.forbidden&hl=en&gl=us failed',
    'HttpError: Network request to https://play.google.com/store/apps/details?id=com.asobeast.qa.captcha&hl=en&gl=us failed',
    'HttpError: Network request to https://play.google.com/store/search?q=429+rate+limit&c=apps&hl=en&gl=us failed',
    'HttpError: Network request to https://play.google.com/store/search?q=451+unusual+traffic&c=apps&hl=en&gl=us failed',
  ])(
    'reads a network failure as transport whatever its address says: %s',
    (message) => {
      expect(classifyFailure(message)).toBe(ProxyOutcome.TRANSPORT);
    },
  );

  it('reads an answered failure by its status, not by the words of its address', () => {
    expect(
      classifyFailure(
        'HttpError: Request to https://play.google.com/store/search?q=social+network+proxy&c=apps failed with status 500',
      ),
    ).toBeNull();
    expect(
      classifyFailure(
        'HttpError: Request to https://play.google.com/store/search?q=consent&c=apps failed with status 403',
      ),
    ).toBe(ProxyOutcome.BLOCKED);
    expect(
      classifyFailure(
        'HttpError: Request to https://play.google.com/store/search?q=network&c=apps failed with status 429',
      ),
    ).toBe(ProxyOutcome.RATE_LIMITED);
  });

  it('keeps reading a block the scraper names as a block', () => {
    expect(
      classifyFailure('BlockedError: Blocked by Google Play (consent wall)'),
    ).toBe(ProxyOutcome.BLOCKED);
    expect(
      classifyFailure(
        'BlockedError: Blocked by Google Play (captcha challenge)',
      ),
    ).toBe(ProxyOutcome.BLOCKED);
  });

  it('cools an endpoint for a network failure, not a block, when the address names one', () => {
    const failure = new StoreRequestError(
      Store.GOOGLE_PLAY,
      'getApp',
      'HttpError: Network request to https://play.google.com/store/apps/details?id=com.asobeast.qa.consent&hl=en&gl=us failed',
    );

    expect(outcomeOf(failure)).toBe(ProxyOutcome.TRANSPORT);
  });

  it('cools an endpoint for a raw network error the same way', () => {
    const failure = new Error(
      'Network request to https://play.google.com/store/search?q=rate+limit+forbidden&c=apps failed',
    );

    expect(outcomeOf(failure)).toBe(ProxyOutcome.TRANSPORT);
  });

  it('backs off further with every consecutive failure', () => {
    expect(cooldownMs(ProxyOutcome.TRANSPORT, 1)).toBe(30_000);
    expect(cooldownMs(ProxyOutcome.TRANSPORT, 2)).toBe(60_000);
    expect(cooldownMs(ProxyOutcome.TRANSPORT, 3)).toBe(120_000);
  });

  it('cools a block down far longer than a dropped connection', () => {
    expect(cooldownMs(ProxyOutcome.BLOCKED, 1)).toBeGreaterThan(
      cooldownMs(ProxyOutcome.TRANSPORT, 1),
    );
    expect(cooldownMs(ProxyOutcome.SILENT, 1)).toBeGreaterThan(
      cooldownMs(ProxyOutcome.RATE_LIMITED, 1),
    );
  });

  it('caps the backoff so an endpoint can always come back', () => {
    expect(cooldownMs(ProxyOutcome.BLOCKED, 99)).toBe(24 * 60 * 60_000);
  });

  it('never cools down after a success', () => {
    expect(cooldownMs(ProxyOutcome.SUCCESS, 5)).toBe(0);
  });
});

describe('outcomeOf', () => {
  it('classifies the cause a store request wrapped', () => {
    expect(
      outcomeOf(
        new StoreRequestError(Store.APP_STORE, 'search', 'status 429 received'),
      ),
    ).toBe(ProxyOutcome.RATE_LIMITED);
  });

  it('treats an implausible result as a silent failure', () => {
    expect(
      outcomeOf(new ImplausibleResultError(Store.GOOGLE_PLAY, 'no results')),
    ).toBe(ProxyOutcome.SILENT);
  });

  it('blames no endpoint for an origin that answers empty to everyone', () => {
    expect(
      outcomeOf(
        new ImplausibleResultError(Store.APP_STORE, 'empty review feed', {
          retryable: true,
        }),
      ),
    ).toBeNull();
  });

  it('blames no endpoint when the pool never handed one out', () => {
    expect(
      outcomeOf(new ProxyPoolUnavailableError(Store.APP_STORE, 1, 1)),
    ).toBeNull();
  });

  it('blames no endpoint for queued work put back over a refused account', () => {
    const refused = new StoreRequestError(
      Store.APP_STORE,
      'search',
      'fetch failed',
      {
        cause: new TypeError('fetch failed', {
          cause: new ProxyTunnelRefusedError(402),
        }),
      },
    );

    expect(
      outcomeOf(
        new ProxyAccountRefusedError(Store.APP_STORE, 402, 300_000, {
          cause: refused,
        }),
      ),
    ).toBeNull();
  });

  it('blames no endpoint when the store simply has no such app', () => {
    expect(
      outcomeOf(new StoreAppNotFoundError(Store.GOOGLE_PLAY, 'com.proxy.app')),
    ).toBeNull();
  });

  it('blames no endpoint for a failure that is not about the network', () => {
    expect(outcomeOf(new Error('workspace missing'))).toBeNull();
    expect(outcomeOf('boom')).toBeNull();
  });
});
