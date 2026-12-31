import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { STATUS_CODES } from 'node:http';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import {
  ApiErrorEnvelope,
  HealthStatus,
  InvalidStoreUrlError,
  UnknownStorefrontError,
} from '@asobeast/shared';
import { AiAllowanceExceededError } from '../ai/ai-allowance.errors';
import { EntitlementRequiredError } from '../auth/auth.errors';
import { WorkspaceSuspendedError } from '../auth/abuse/abuse.errors';
import {
  CredentialRateLimitError,
  RateLimitExceededError,
  RequestThrottledError,
} from '../auth/rate-limit/rate-limit.errors';
import {
  applyRateHeaders,
  headersForRefusal,
} from '../auth/rate-limit/rate-headers';
import type { AuthenticatedRequest } from '../auth/auth.types';
import { QuotaExceededError } from '../auth/quota.errors';
import { varyByLocale } from '../i18n/request-locale';
import { KeywordLoadBusyError } from '../keyword-load/keyword-load.errors';
import { RedisUnavailableError } from '../redis/redis.errors';
import { DatabaseUnavailableError } from '../health/health.errors';
import {
  DatabaseBusyError,
  DatabaseUnreachableError,
  StatementTimeoutError,
} from '../prisma/prisma.errors';
import { BillingConflictError } from '../billing/billing.errors';
import { UnknownPriceError } from '../billing/price-catalog';
import { ErrorTracking } from '../observability/error-tracking.service';
import { UnknownChartKeyError } from '../charts/chart-key';
import { KeptReplyChangedError } from '../reviews/kept-reply-changed.error';
import { StoreReplyChangedError } from '../reviews/store-reply-changed.error';
import { thrownText } from './logging/error-argument';
import { pathWithoutQuery, withoutQueryEcho } from './request-path';
import {
  StoreAppNotFoundError,
  StoreNotSupportedError,
  StorePoolBusyError,
  StoreRequestError,
  UnsearchableAppError,
} from '../store-providers/errors';
import { ProxyPoolStoppingError } from '../store-providers/egress/proxy-pool.service';

const CLIENT_ERROR_STATUS: number = HttpStatus.BAD_REQUEST;
const SERVER_ERROR_STATUS: number = HttpStatus.INTERNAL_SERVER_ERROR;
const UNAUTHORIZED_STATUS: number = HttpStatus.UNAUTHORIZED;
const BEARER_CHALLENGE = 'Bearer realm="asobeast"';
const STOPPING_RETRY_SECONDS = 5;

type ResolvedError = Pick<
  ApiErrorEnvelope,
  | 'statusCode'
  | 'error'
  | 'message'
  | 'quota'
  | 'entitlement'
  | 'billing'
  | 'rateLimit'
  | 'aiAllowance'
  | 'retryAfterSeconds'
  | 'notStarted'
  | 'storeReply'
  | 'keptReply'
> & { health?: HealthStatus };

interface ExposableError extends Error {
  status?: unknown;
  expose?: unknown;
}

function exposedClientError(exception: unknown): ResolvedError | undefined {
  if (!(exception instanceof Error)) return undefined;
  const { status, expose } = exception as ExposableError;
  if (expose !== true || typeof status !== 'number') return undefined;
  const error = STATUS_CODES[status];
  if (
    error === undefined ||
    status < CLIENT_ERROR_STATUS ||
    status >= SERVER_ERROR_STATUS
  ) {
    return undefined;
  }
  return { statusCode: status, error, message: exception.message };
}

const isReportable = (exception: unknown, statusCode: number): boolean =>
  statusCode >= SERVER_ERROR_STATUS &&
  !(exception instanceof StoreRequestError && exception.unreachable) &&
  !(exception instanceof ProxyPoolStoppingError) &&
  !(exception instanceof KeywordLoadBusyError);

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  constructor(private readonly tracking: ErrorTracking) {}

  catch(exception: unknown, host: ArgumentsHost): void {
    const http = host.switchToHttp();
    const request = http.getRequest<Request & AuthenticatedRequest>();
    const response = http.getResponse<Response>();
    varyByLocale(request, response);
    const resolved = this.resolve(exception);
    if (isReportable(exception, resolved.statusCode)) {
      this.tracking.capture(exception);
    }
    const { health, ...error } = resolved;
    const envelope: ApiErrorEnvelope = {
      ...withoutQueryEcho(error, request),
      path: pathWithoutQuery(request.url),
      timestamp: new Date().toISOString(),
    };
    if (resolved.statusCode === UNAUTHORIZED_STATUS) {
      response.setHeader('WWW-Authenticate', BEARER_CHALLENGE);
    }
    if (resolved.retryAfterSeconds !== undefined) {
      response.setHeader('Retry-After', String(resolved.retryAfterSeconds));
    }
    if (resolved.rateLimit) {
      applyRateHeaders(response, headersForRefusal(resolved.rateLimit));
    }
    response.status(resolved.statusCode).json({ ...health, ...envelope });
  }

  private resolve(exception: unknown): ResolvedError {
    if (
      exception instanceof InvalidStoreUrlError ||
      exception instanceof UnknownStorefrontError ||
      exception instanceof UnknownChartKeyError
    ) {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: exception.message,
      };
    }
    if (exception instanceof UnsearchableAppError) {
      return {
        statusCode: HttpStatus.UNPROCESSABLE_ENTITY,
        error: 'Unprocessable Entity',
        message: exception.message,
      };
    }
    if (exception instanceof StoreNotSupportedError) {
      return {
        statusCode: HttpStatus.NOT_IMPLEMENTED,
        error: 'Not Implemented',
        message: exception.message,
      };
    }
    if (exception instanceof StoreAppNotFoundError) {
      this.logger.warn(exception.message);
      return {
        statusCode: HttpStatus.NOT_FOUND,
        error: 'Not Found',
        message: exception.userMessage,
      };
    }
    if (exception instanceof StorePoolBusyError) {
      this.logger.warn(exception.message);
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message: exception.userMessage,
        retryAfterSeconds: exception.retryAfterSeconds,
      };
    }
    if (exception instanceof ProxyPoolStoppingError) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message: 'The API is restarting. Try again in a few seconds.',
        retryAfterSeconds: STOPPING_RETRY_SECONDS,
      };
    }
    if (exception instanceof StoreRequestError) {
      this.logger.warn(exception.message);
      return {
        statusCode: HttpStatus.BAD_GATEWAY,
        error: 'Bad Gateway',
        message: exception.userMessage,
      };
    }
    if (exception instanceof UnknownPriceError) {
      this.logger.error(exception.message);
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        error: 'Bad Request',
        message: 'That plan is not for sale on this instance',
      };
    }
    if (exception instanceof WorkspaceSuspendedError) {
      return {
        statusCode: HttpStatus.FORBIDDEN,
        error: 'Forbidden',
        message: exception.message,
      };
    }
    if (
      exception instanceof CredentialRateLimitError ||
      exception instanceof RequestThrottledError
    ) {
      return {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        message: exception.message,
        retryAfterSeconds: exception.retryAfterSeconds,
      };
    }
    if (exception instanceof RateLimitExceededError) {
      return {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        message: exception.message,
        rateLimit: exception.detail,
        retryAfterSeconds: exception.detail.resetSeconds,
      };
    }
    if (exception instanceof RedisUnavailableError) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message: exception.message,
        retryAfterSeconds: exception.retryAfterSeconds,
      };
    }
    if (exception instanceof DatabaseUnavailableError) {
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message: exception.message,
        retryAfterSeconds: exception.retryAfterSeconds,
        health: exception.health,
      };
    }
    if (exception instanceof KeywordLoadBusyError) {
      this.logger.warn(exception.message);
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message: exception.message,
        retryAfterSeconds: exception.retryAfterSeconds,
        notStarted: true,
      };
    }
    if (
      exception instanceof StatementTimeoutError ||
      exception instanceof DatabaseBusyError ||
      exception instanceof DatabaseUnreachableError
    ) {
      this.logger.warn(exception.message);
      return {
        statusCode: HttpStatus.SERVICE_UNAVAILABLE,
        error: 'Service Unavailable',
        message: exception.message,
        retryAfterSeconds: exception.retryAfterSeconds,
      };
    }
    if (exception instanceof AiAllowanceExceededError) {
      return {
        statusCode: HttpStatus.TOO_MANY_REQUESTS,
        error: 'Too Many Requests',
        message: exception.message,
        aiAllowance: exception.detail,
        retryAfterSeconds: exception.retryAfterSeconds,
      };
    }
    if (exception instanceof QuotaExceededError) {
      return {
        statusCode: HttpStatus.FORBIDDEN,
        error: 'Forbidden',
        message: exception.message,
        quota: exception.detail,
      };
    }
    if (exception instanceof BillingConflictError) {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        message: exception.message,
        billing: exception.detail,
      };
    }
    if (exception instanceof StoreReplyChangedError) {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        message: exception.message,
        storeReply: exception.detail,
      };
    }
    if (exception instanceof KeptReplyChangedError) {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        message: exception.message,
        keptReply: exception.detail,
      };
    }
    if (exception instanceof EntitlementRequiredError) {
      return {
        statusCode: HttpStatus.PAYMENT_REQUIRED,
        error: 'Payment Required',
        message: exception.message,
        entitlement: exception.detail,
      };
    }
    if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === 'P2025'
    ) {
      return {
        statusCode: HttpStatus.NOT_FOUND,
        error: 'Not Found',
        message: 'Resource not found',
      };
    }
    if (
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === 'P2002'
    ) {
      return {
        statusCode: HttpStatus.CONFLICT,
        error: 'Conflict',
        message: 'Resource already exists',
      };
    }
    if (exception instanceof HttpException) {
      return this.fromHttp(exception);
    }
    const exposed = exposedClientError(exception);
    if (exposed) return exposed;
    if (exception instanceof Error) {
      this.logger.error('Unhandled exception', exception);
    } else {
      this.logger.error(`Unhandled exception: ${thrownText(exception)}`);
    }
    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      error: 'Internal Server Error',
      message: 'Internal server error',
    };
  }

  private fromHttp(exception: HttpException): ResolvedError {
    const statusCode = exception.getStatus();
    const statusText = STATUS_CODES[statusCode] ?? exception.name;
    const body = exception.getResponse();
    if (typeof body === 'string') {
      return { statusCode, error: statusText, message: body };
    }
    const record = body as Record<string, unknown>;
    const message = Array.isArray(record.message)
      ? record.message.join(', ')
      : typeof record.message === 'string'
        ? record.message
        : exception.message;
    const error = typeof record.error === 'string' ? record.error : statusText;
    return { statusCode, error, message };
  }
}
