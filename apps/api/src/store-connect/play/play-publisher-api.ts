import {
  GcsError,
  GcsRateLimitedError,
  GcsRejectedError,
  googleTokenExchange,
  isSuccess,
} from './gcs-api';
import type { GcsResponse, GcsTransport } from './gcs-transport';
import {
  GOOGLE_TOKEN_AUDIENCE,
  type GoogleGrant,
  GoogleTokenCache,
} from './service-account';

export const PLAY_PUBLISHER_ORIGIN = 'https://androidpublisher.googleapis.com';

export interface PlayPublisherOrigins {
  token: string;
  publisher: string;
}

export const PLAY_PUBLISHER_ORIGINS: PlayPublisherOrigins = {
  token: GOOGLE_TOKEN_AUDIENCE,
  publisher: PLAY_PUBLISHER_ORIGIN,
};

export class PlayReplyRefusedError extends GcsError {}

export class PlayReviewMissingError extends GcsError {}

export class PlayForbiddenError extends GcsError {}

export class PlayApiDisabledError extends GcsError {
  constructor(
    message: string,
    status: number,
    readonly project: string | null,
  ) {
    super(message, status);
  }
}

export interface PlayReply {
  replyText: string;
  lastEdited: Date;
}

export type PlayReplyRead =
  { checked: true; reply: PlayReply | null } | { checked: false };

interface ReviewAnswer {
  comments?: {
    developerComment?: {
      text?: string;
      lastModified?: { seconds?: string | number };
    };
  }[];
}

interface ReplyAnswer {
  result?: {
    replyText?: string;
    lastEdited?: { seconds?: string | number };
  };
}

interface GoogleErrorEntry {
  reason?: unknown;
  metadata?: { consumer?: unknown };
}

interface GoogleError {
  message?: unknown;
  errors?: unknown;
  details?: unknown;
}

const DISABLED_REASONS = new Set(['SERVICE_DISABLED', 'accessNotConfigured']);
const UNUSED_IN_PROJECT = /has not been used in project (\d+)/;
const CONSUMER_PROJECT = /^projects\/(\d+)$/;

const googleErrorOf = (body: unknown): GoogleError | null =>
  (body as { error?: GoogleError } | null)?.error ?? null;

const entriesOf = (value: unknown): GoogleErrorEntry[] =>
  Array.isArray(value)
    ? value.filter(
        (entry): entry is GoogleErrorEntry =>
          typeof entry === 'object' && entry !== null,
      )
    : [];

const googleMessage = (error: GoogleError | null): string | null =>
  typeof error?.message === 'string' && error.message.length > 0
    ? error.message
    : null;

const isServiceDisabled = (error: GoogleError | null, message: string) =>
  [...entriesOf(error?.errors), ...entriesOf(error?.details)].some(
    ({ reason }) => typeof reason === 'string' && DISABLED_REASONS.has(reason),
  ) || UNUSED_IN_PROJECT.test(message);

function disabledProject(
  error: GoogleError | null,
  message: string,
): string | null {
  const consumer = entriesOf(error?.details)
    .map((entry) => entry.metadata?.consumer)
    .find((value): value is string => typeof value === 'string');
  return (
    consumer?.match(CONSUMER_PROJECT)?.[1] ??
    message.match(UNUSED_IN_PROJECT)?.[1] ??
    null
  );
}

function forbiddenErrorOf(
  error: GoogleError | null,
  message: string,
  status: number,
): GcsError {
  return isServiceDisabled(error, message)
    ? new PlayApiDisabledError(message, status, disabledProject(error, message))
    : new PlayForbiddenError(message, status);
}

function reviewErrorOf(response: GcsResponse, asked: string): GcsError {
  const { status } = response;
  const error = googleErrorOf(response.body);
  const message =
    googleMessage(error) ?? `Google answered ${status} to ${asked}`;
  if (status === 400) return new PlayReplyRefusedError(message, status);
  if (status === 401) return new GcsRejectedError(message, status);
  if (status === 403) return forbiddenErrorOf(error, message, status);
  if (status === 404) return new PlayReviewMissingError(message, status);
  if (status === 429) return new GcsRateLimitedError(message, status);
  return new GcsError(message, status);
}

const UNCHECKABLE_STATUSES = new Set([400, 404]);
const UNREADABLE_REVIEW =
  'Google Play answered with something AsoBeast could not read';

const editedAt = (seconds: string | number | undefined): Date | null => {
  const epoch = Number(seconds);
  return Number.isFinite(epoch) && epoch > 0 ? new Date(epoch * 1000) : null;
};

function developerReplyIn(body: unknown): PlayReply | null {
  const comments = (body as ReviewAnswer | null)?.comments;
  if (!Array.isArray(comments)) throw new GcsError(UNREADABLE_REVIEW, 502);
  const reply = comments.find(
    ({ developerComment }) => developerComment,
  )?.developerComment;
  if (!reply) return null;
  const lastEdited = editedAt(reply.lastModified?.seconds);
  if (!reply.text?.trim() || !lastEdited) {
    throw new GcsError(UNREADABLE_REVIEW, 502);
  }
  return { replyText: reply.text, lastEdited };
}

export class PlayPublisherApi {
  private readonly tokens: GoogleTokenCache;

  constructor(
    private readonly transport: GcsTransport,
    grant: GoogleGrant,
    private readonly origins: PlayPublisherOrigins = PLAY_PUBLISHER_ORIGINS,
  ) {
    this.tokens = new GoogleTokenCache(
      grant,
      googleTokenExchange(transport, origins.token),
    );
  }

  async signIn(): Promise<void> {
    await this.tokens.get();
  }

  async currentReply(
    packageName: string,
    reviewId: string,
  ): Promise<PlayReplyRead> {
    const response = await this.transport({
      method: 'GET',
      url: this.reviewUrl(packageName, reviewId),
      bearer: await this.tokens.get(),
    });
    if (UNCHECKABLE_STATUSES.has(response.status)) return { checked: false };
    if (!isSuccess(response)) throw reviewErrorOf(response, 'the review read');
    return { checked: true, reply: developerReplyIn(response.body) };
  }

  async reply(
    packageName: string,
    reviewId: string,
    text: string,
  ): Promise<PlayReply> {
    const response = await this.transport({
      method: 'POST',
      url: `${this.reviewUrl(packageName, reviewId)}:reply`,
      bearer: await this.tokens.get(),
      json: { replyText: text },
    });
    if (!isSuccess(response)) throw reviewErrorOf(response, 'the reply');
    const result = (response.body as ReplyAnswer | null)?.result;
    return {
      replyText: result?.replyText ?? text,
      lastEdited: editedAt(result?.lastEdited?.seconds) ?? new Date(),
    };
  }

  private reviewUrl(packageName: string, reviewId: string): string {
    return `${this.origins.publisher}/androidpublisher/v3/applications/${encodeURIComponent(packageName)}/reviews/${encodeURIComponent(reviewId)}`;
  }
}
