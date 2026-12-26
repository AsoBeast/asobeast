import {
  type AiSettingsState,
  type AiSettingsTestResult,
  type UpdateAiSettingsRequest,
} from '@asobeast/shared';
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecretBox, SecretBoxError } from '../common/crypto/secret-box';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env, OPENAI_BASE_URL_SCHEMA } from '../config/env';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { SECRET_BOX } from '../store-connect/secret-box.provider';
import { aiProviderOf } from './ai-provider';
import {
  AiClient,
  AiRequestError,
  buildOpenAiClient,
  createOpenAiClient,
} from './openai.client';

const SETTINGS_ID = 'default';
const SEAL_CONTEXT = 'ai-settings:default';
const SETTINGS_LOCK = 5_204_118;
const RETRY_DELAYS_MS: readonly number[] = [5_000, 15_000, 60_000];
const READ_JUSTIFICATION = 'AI provider settings are operator-owned';
const WRITE_JUSTIFICATION = 'operator updates instance AI provider settings';

export const AI_SETTINGS_LOCKED_MESSAGE =
  'AI settings are locked by environment variables.';
export const AI_ENCRYPTION_REQUIRED_MESSAGE =
  'AI settings require STORE_CONNECT_ENCRYPTION_KEY.';

const TEST_SCHEMA = {
  name: 'connection_test',
  schema: {
    type: 'object',
    properties: { ok: { type: 'boolean' } },
    required: ['ok'],
    additionalProperties: false,
  },
};

const SETTINGS_SELECT = {
  provider: true,
  apiKeyCiphertext: true,
  baseUrl: true,
  model: true,
  updatedAt: true,
} satisfies Prisma.AiSettingsSelect;

interface StoredSettingsRow {
  provider: string;
  apiKeyCiphertext: string | null;
  baseUrl: string | null;
  model: string | null;
  updatedAt: Date;
}

const trimToNull = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const isConnectionTestAnswer = (output: unknown): boolean =>
  typeof output === 'object' &&
  output !== null &&
  'ok' in output &&
  output.ok === true;

@Injectable()
export class AiSettingsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiSettingsService.name);
  private cached: StoredSettingsRow | null = null;
  private loaded = false;
  private cacheGeneration = 0;
  private commitSeq = 0;
  private publishedSeq = 0;
  private warnedUnopenableKey: string | null = null;
  private retryTimer: NodeJS.Timeout | null = null;
  private retryAttempt = 0;
  private inFlightLoad: Promise<StoredSettingsRow | null> | null = null;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
    @Inject(SECRET_BOX) private readonly box: SecretBox | null,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.isLockedByEnv()) return;
    await this.loadQuietly();
  }

  onModuleDestroy(): void {
    this.clearRetryTimer();
  }

  isLockedByEnv(): boolean {
    return Boolean(
      this.config.get('OPENAI_API_KEY', { infer: true }) ||
      this.config.get('OPENAI_BASE_URL', { infer: true }) ||
      this.config.get('AI_MODEL_FROM_ENV', { infer: true }),
    );
  }

  resolveClient(): AiClient | null {
    if (this.isLockedByEnv()) {
      return createOpenAiClient(this.config);
    }
    if (!this.loaded) {
      void this.loadQuietly();
    }
    const row = this.cached;
    if (!row?.apiKeyCiphertext) return null;
    const apiKey = this.openKey(row.apiKeyCiphertext);
    if (!apiKey) return null;
    const model =
      trimToNull(row.model) ?? this.config.get('AI_MODEL', { infer: true });
    return buildOpenAiClient({
      apiKey,
      baseUrl: row.baseUrl ?? undefined,
      model,
      maxOutputTokens: this.config.get('AI_MAX_OUTPUT_TOKENS', { infer: true }),
    });
  }

  async getState(): Promise<AiSettingsState> {
    if (this.isLockedByEnv()) {
      const apiKey = this.config.get('OPENAI_API_KEY', { infer: true });
      const baseUrl = this.config.get('OPENAI_BASE_URL', { infer: true });
      const model = this.config.get('AI_MODEL', { infer: true });
      return {
        provider: aiProviderOf(baseUrl),
        apiKeySet: Boolean(apiKey),
        baseUrl: baseUrl ?? null,
        model: model ?? null,
        configured: Boolean(apiKey),
        lockedByEnv: true,
        encryptionAvailable: this.box !== null,
        updatedAt: null,
      };
    }
    const row = await this.reload();
    return this.stateFromRow(row);
  }

  async save(input: UpdateAiSettingsRequest): Promise<AiSettingsState> {
    if (this.isLockedByEnv()) {
      throw new ConflictException(AI_SETTINGS_LOCKED_MESSAGE);
    }
    const box = this.box;
    if (!box) {
      throw new ConflictException(AI_ENCRYPTION_REQUIRED_MESSAGE);
    }
    const { saved, seq } =
      await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        WRITE_JUSTIFICATION,
        () =>
          this.prisma.withTransaction(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SETTINGS_LOCK})`;
            const current = await tx.aiSettings.findUnique({
              where: { id: SETTINGS_ID },
              select: SETTINGS_SELECT,
            });
            const nextBaseUrl = this.resolveBaseUrl(
              input.baseUrl,
              current?.baseUrl,
            );
            const nextProvider = aiProviderOf(nextBaseUrl ?? undefined);
            if (
              input.provider !== undefined &&
              input.provider !== nextProvider
            ) {
              throw new BadRequestException(
                `Provider ${input.provider} does not match the configured base URL (${nextProvider}).`,
              );
            }
            const baseUrlChanged = nextBaseUrl !== (current?.baseUrl ?? null);
            const nextCiphertext = this.resolveApiKeyCiphertext(
              box,
              input.apiKey,
              current?.apiKeyCiphertext ?? null,
              baseUrlChanged,
            );
            const nextModel =
              input.model === undefined
                ? (current?.model ?? null)
                : trimToNull(input.model);

            const row = await tx.aiSettings.upsert({
              where: { id: SETTINGS_ID },
              create: {
                id: SETTINGS_ID,
                provider: nextProvider,
                apiKeyCiphertext: nextCiphertext,
                baseUrl: nextBaseUrl,
                model: nextModel,
              },
              update: {
                provider: nextProvider,
                apiKeyCiphertext: nextCiphertext,
                baseUrl: nextBaseUrl,
                model: nextModel,
              },
              select: SETTINGS_SELECT,
            });
            this.commitSeq += 1;
            return { saved: row, seq: this.commitSeq };
          }),
      );
    if (seq > this.publishedSeq) {
      this.publishedSeq = seq;
      this.cacheGeneration += 1;
      this.cached = saved;
      this.loaded = true;
      this.retryAttempt = 0;
      this.clearRetryTimer();
    }
    this.warnIfOpenRegistration(saved.apiKeyCiphertext !== null);
    return this.stateFromRow(saved);
  }

  async testConnection(): Promise<AiSettingsTestResult> {
    const client = this.resolveClient();
    if (!client) {
      return {
        ok: false,
        provider: null,
        model: null,
        error: 'AI is not configured.',
      };
    }
    try {
      const { output } = await client.structured({
        system: 'Reply with {"ok": true}.',
        content: [{ type: 'text', text: 'Connection check.' }],
        schema: TEST_SCHEMA,
      });
      if (!isConnectionTestAnswer(output)) {
        return {
          ok: false,
          provider: client.provider,
          model: client.model,
          error: 'AI connection test returned an unexpected answer.',
        };
      }
      return {
        ok: true,
        provider: client.provider,
        model: client.model,
        error: null,
      };
    } catch (error) {
      return {
        ok: false,
        provider: client.provider,
        model: client.model,
        error:
          error instanceof AiRequestError
            ? error.message
            : 'AI connection test failed.',
      };
    }
  }

  private async loadQuietly(): Promise<void> {
    if (this.inFlightLoad) {
      await this.inFlightLoad.catch(() => undefined);
      return;
    }
    try {
      const promise = this.reload();
      this.inFlightLoad = promise;
      await promise;
    } catch (error) {
      this.logger.warn('could not load AI settings', error);
      this.scheduleRetry();
    } finally {
      this.inFlightLoad = null;
    }
  }

  private scheduleRetry(): void {
    if (this.retryTimer) return;
    const index = Math.min(this.retryAttempt, RETRY_DELAYS_MS.length - 1);
    const delay = RETRY_DELAYS_MS[index];
    this.retryAttempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.loaded && !this.isLockedByEnv()) {
        void this.loadQuietly();
      }
    }, delay);
    this.retryTimer.unref();
  }

  private clearRetryTimer(): void {
    if (!this.retryTimer) return;
    clearTimeout(this.retryTimer);
    this.retryTimer = null;
  }

  private async reload(): Promise<StoredSettingsRow | null> {
    const generation = this.cacheGeneration;
    const row = await this.readRow();
    const fresh = row ? await this.resealIfNeeded(row) : null;
    if (generation === this.cacheGeneration) {
      this.cached = fresh;
      this.loaded = true;
      this.retryAttempt = 0;
      this.clearRetryTimer();
    }
    return fresh;
  }

  private warnIfOpenRegistration(hasKey: boolean): void {
    if (
      hasKey &&
      this.config.get('NODE_ENV', { infer: true }) === 'production' &&
      this.config.get('AUTH_ALLOW_REGISTRATION', { infer: true }) &&
      !this.config.get('BILLING_ENABLED', { infer: true }) &&
      this.config.get('AI_CALLS_PER_MONTH', { infer: true }) === null
    ) {
      this.logger.warn(
        'An AI API key is saved on a self-hosted instance with open registration and no AI_CALLS_PER_MONTH. Every account that registers can make unlimited AI calls on your key. Set AI_CALLS_PER_MONTH to the calls each workspace may make per month, or close registration with AUTH_ALLOW_REGISTRATION=false.',
      );
    }
  }

  private readRow(): Promise<StoredSettingsRow | null> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      READ_JUSTIFICATION,
      () =>
        this.prisma.aiSettings.findUnique({
          where: { id: SETTINGS_ID },
          select: SETTINGS_SELECT,
        }),
    );
  }

  private async resealIfNeeded(
    row: StoredSettingsRow,
  ): Promise<StoredSettingsRow | null> {
    const box = this.box;
    const ciphertext = row.apiKeyCiphertext;
    if (!box || !ciphertext || box.isCurrent(ciphertext)) return row;
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      WRITE_JUSTIFICATION,
      () =>
        this.prisma.withTransaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(${SETTINGS_LOCK})`;
          const latest = await tx.aiSettings.findUnique({
            where: { id: SETTINGS_ID },
            select: SETTINGS_SELECT,
          });
          const latestCiphertext = latest?.apiKeyCiphertext ?? null;
          if (!latest || !latestCiphertext || box.isCurrent(latestCiphertext)) {
            return latest;
          }
          const plaintext = this.openKey(latestCiphertext);
          if (!plaintext) return latest;
          const resealed = box.seal(plaintext, SEAL_CONTEXT);
          return tx.aiSettings.update({
            where: { id: SETTINGS_ID },
            data: { apiKeyCiphertext: resealed },
            select: SETTINGS_SELECT,
          });
        }),
    );
  }

  private resolveBaseUrl(
    incoming: string | null | undefined,
    current: string | null | undefined,
  ): string | null {
    if (incoming === undefined) return current ?? null;
    const trimmed = trimToNull(incoming);
    if (trimmed === null) return null;
    const parsed = OPENAI_BASE_URL_SCHEMA.safeParse(trimmed);
    if (!parsed.success) {
      throw new BadRequestException(
        parsed.error.issues[0]?.message ?? 'Invalid base URL.',
      );
    }
    return parsed.data;
  }

  private resolveApiKeyCiphertext(
    box: SecretBox,
    incoming: string | null | undefined,
    currentCiphertext: string | null,
    baseUrlChanged: boolean,
  ): string | null {
    if (incoming === undefined) {
      return baseUrlChanged ? null : currentCiphertext;
    }
    const trimmed = trimToNull(incoming);
    if (trimmed === null) return null;
    return box.seal(trimmed, SEAL_CONTEXT);
  }

  private openKey(ciphertext: string): string | null {
    if (!this.box) return null;
    try {
      const plaintext = this.box.open(ciphertext, SEAL_CONTEXT);
      if (this.warnedUnopenableKey === ciphertext) {
        this.warnedUnopenableKey = null;
      }
      return plaintext;
    } catch (error) {
      if (error instanceof SecretBoxError) {
        if (this.warnedUnopenableKey !== ciphertext) {
          this.warnedUnopenableKey = ciphertext;
          this.logger.warn('could not decrypt stored AI API key', error);
        }
        return null;
      }
      throw error;
    }
  }

  private stateFromRow(row: StoredSettingsRow | null): AiSettingsState {
    const ciphertext = row?.apiKeyCiphertext ?? null;
    const apiKeySet = ciphertext !== null && this.openKey(ciphertext) !== null;
    const baseUrl = row?.baseUrl ?? null;
    const provider = aiProviderOf(baseUrl ?? undefined);
    const model =
      trimToNull(row?.model) ?? this.config.get('AI_MODEL', { infer: true });
    return {
      provider,
      apiKeySet,
      baseUrl,
      model: model ?? null,
      configured: apiKeySet,
      lockedByEnv: false,
      encryptionAvailable: this.box !== null,
      updatedAt: row?.updatedAt.toISOString() ?? null,
    };
  }
}
