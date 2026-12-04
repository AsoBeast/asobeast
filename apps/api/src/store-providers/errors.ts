import { type ProxyOutcome, Store } from '@prisma/client';
import { classifyFailure } from './egress/proxy-outcome';
import { withoutAddresses } from './failure-text';
import {
  ON_DEMAND_STORE_DEADLINE_MS,
  storeDeadlinePassed,
} from './store-deadline';

const STORE_NAMES: Record<Store, string> = {
  APP_STORE: 'The App Store',
  GOOGLE_PLAY: 'Google Play',
};

const IN_SENTENCE_NAMES: Record<Store, string> = {
  APP_STORE: 'the App Store',
  GOOGLE_PLAY: 'Google Play',
};

const BUSY_RETRY_SECONDS = { min: 2, max: 10 } as const;

export const TRANSPORT_MESSAGES = [
  'ECONNRESET',
  'ECONNREFUSED',
  'ETIMEDOUT',
  'EHOSTUNREACH',
  'ENETUNREACH',
  'EPIPE',
  'EAI_AGAIN',
  'ENOTFOUND',
  'UND_ERR',
  'socket hang up',
  'tunneling socket',
  'timeout',
  'fetch failed',
  'network request to',
  'rate limited',
] as const;

export const TRANSPORT_STATUSES = [429, 503] as const;

const STATUSES = TRANSPORT_STATUSES.join('|');

function mentionsTransport(text: string): boolean {
  const lowered = text.toLowerCase();
  return TRANSPORT_MESSAGES.some((marker) =>
    lowered.includes(marker.toLowerCase()),
  );
}

const TRANSPORT_STATUS = new RegExp(
  `(?:status|http)\\s+(?:${STATUSES})(?!\\d)`,
  'i',
);

export type StoreFailureReason =
  'deadline' | 'slow' | 'refused' | 'unreachable' | 'unreadable';

const DEADLINE_SECONDS = ON_DEMAND_STORE_DEADLINE_MS / 1000;
const ABORTED = /TimeoutError|AbortError|operation was aborted/i;

const FAILURE_SENTENCES: Record<StoreFailureReason, (store: string) => string> =
  {
    deadline: (store) =>
      `${store} took longer than ${DEADLINE_SECONDS} seconds to answer. Try again in a few minutes.`,
    slow: (store) =>
      `${store} took too long to answer. Try again in a few minutes.`,
    refused: (store) =>
      `${store} turned the request away for now. Try again in a few minutes.`,
    unreachable: (store) =>
      `${store} could not be reached. Try again in a few minutes.`,
    unreadable: (store) =>
      `${store} answered something asobeast could not read. Try again later.`,
  };

const OUTCOME_REASONS: Partial<Record<ProxyOutcome, StoreFailureReason>> = {
  RATE_LIMITED: 'refused',
  BLOCKED: 'refused',
  TRANSPORT: 'unreachable',
};

function reasonOf(text: string, deadlinePassed: boolean): StoreFailureReason {
  if (ABORTED.test(text)) return deadlinePassed ? 'deadline' : 'slow';
  const outcome = classifyFailure(text);
  const classified = outcome && OUTCOME_REASONS[outcome];
  if (classified) return classified;
  if (TRANSPORT_STATUS.test(text)) return 'refused';
  return mentionsTransport(text) ? 'unreachable' : 'unreadable';
}

export class StoreRequestError extends Error {
  private readonly deadlinePassed = storeDeadlinePassed();
  private readonly failureText: string;

  constructor(
    readonly store: Store,
    readonly method: string,
    readonly causeMessage: string,
    options?: ErrorOptions,
  ) {
    super(`${store} ${method} failed: ${causeMessage}`, options);
    this.name = 'StoreRequestError';
    this.failureText = withoutAddresses(causeMessage);
  }

  get reason(): StoreFailureReason {
    return reasonOf(this.failureText, this.deadlinePassed);
  }

  get userMessage(): string {
    return FAILURE_SENTENCES[this.reason](STORE_NAMES[this.store]);
  }

  get unreachable(): boolean {
    return (
      TRANSPORT_STATUS.test(this.failureText) ||
      mentionsTransport(this.failureText)
    );
  }
}

export class StorePoolBusyError extends StoreRequestError {
  readonly retryAfterSeconds: number;

  constructor(store: Store, waitMs: number) {
    super(
      store,
      'acquire',
      'no proxy endpoint was free within the request budget',
    );
    this.name = 'StorePoolBusyError';
    this.retryAfterSeconds = Math.min(
      Math.max(Math.ceil(waitMs / 1000), BUSY_RETRY_SECONDS.min),
      BUSY_RETRY_SECONDS.max,
    );
  }

  override get userMessage(): string {
    return `This server is busy reaching ${IN_SENTENCE_NAMES[this.store]}. Try again in ${this.retryAfterSeconds} seconds.`;
  }

  override get unreachable(): boolean {
    return true;
  }
}

const REGION_NAMES = new Intl.DisplayNames(['en'], {
  type: 'region',
  fallback: 'none',
});

const regionName = (country: string): string => {
  try {
    return REGION_NAMES.of(country.toUpperCase()) ?? country;
  } catch {
    return country;
  }
};

export interface MissingApp {
  storeAppId: string;
  country: string;
}

export class StoreAppNotFoundError extends Error {
  constructor(
    readonly store: Store,
    readonly storeAppId: string,
    readonly country?: string,
  ) {
    super(
      country === undefined
        ? `${store} has no app ${storeAppId}`
        : `${store} has no app ${storeAppId} in ${country}`,
    );
    this.name = 'StoreAppNotFoundError';
  }

  get userMessage(): string {
    const where =
      this.country === undefined ? '' : ` in ${regionName(this.country)}`;
    return `${STORE_NAMES[this.store]} has no app ${this.storeAppId}${where}.`;
  }
}

export class UnsearchableAppError extends Error {
  constructor(readonly title: string) {
    super(
      `${title} is not available on iPhone, so it cannot rank in the iPhone App Store search that asobeast reads`,
    );
    this.name = 'UnsearchableAppError';
  }
}

export class ImplausibleResultError extends Error {
  readonly retryable: boolean;

  constructor(
    readonly store: Store,
    readonly detail: string,
    options: { retryable?: boolean } = {},
  ) {
    super(`${store} returned an implausible result: ${detail}`);
    this.name = 'ImplausibleResultError';
    this.retryable = options.retryable ?? false;
  }
}

export class StoreNotSupportedError extends Error {
  constructor(readonly store: Store) {
    super(`Store ${store} is not supported`);
    this.name = 'StoreNotSupportedError';
  }
}

export class ScreenshotFetchError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = 'ScreenshotFetchError';
  }
}
