import {
  AI_PROVIDERS,
  type AiProvider,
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
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecretBox, SecretBoxError } from '../common/crypto/secret-box';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env, OPENAI_BASE_URL_SCHEMA } from '../config/env';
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

interface StoredSettingsRow {
  provider: string;
  apiKeyCiphertext: string | null;
  baseUrl: string | null;
  model: string | null;
  updatedAt: Date;
}

const isAiProvider = (value: string): value is AiProvider =>
  (AI_PROVIDERS as readonly string[]).includes(value);

const trimToNull = (value: string | null | undefined): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
};

@Injectable()
export class AiSettingsService implements OnModuleInit {
  private readonly logger = new Logger(AiSettingsService.name);
  private cached: StoredSettingsRow | null = null;

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly prisma: PrismaService,
    private readonly crossTenant: CrossTenantAccess,
    @Optional() @Inject(SECRET_BOX) private readonly box: SecretBox | null,
  ) {}

  async onModuleInit(): Promise<void> {
    if (this.isLockedByEnv()) return;
    try {
      await this.reload();
    } catch (error) {
      this.logger.warn(
        `could not load AI settings at startup: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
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
    const current = await this.readRow();
    const nextBaseUrl = this.resolveBaseUrl(input.baseUrl, current?.baseUrl);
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
    const nextProvider =
      input.provider ?? aiProviderOf(nextBaseUrl ?? undefined);

    const saved =
      await this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
        WRITE_JUSTIFICATION,
        () =>
          this.prisma.aiSettings.upsert({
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
            select: {
              provider: true,
              apiKeyCiphertext: true,
              baseUrl: true,
              model: true,
              updatedAt: true,
            },
          }),
      );
    this.cached = saved;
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
      await client.structured({
        system: 'Reply with {"ok": true}.',
        content: [{ type: 'text', text: 'Connection check.' }],
        schema: TEST_SCHEMA,
      });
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

  private async reload(): Promise<StoredSettingsRow | null> {
    const row = await this.readRow();
    this.cached = row;
    return row;
  }

  private readRow(): Promise<StoredSettingsRow | null> {
    return this.crossTenant.becauseThisWorkIsNotOwnedByOneWorkspace(
      READ_JUSTIFICATION,
      () =>
        this.prisma.aiSettings.findUnique({
          where: { id: SETTINGS_ID },
          select: {
            provider: true,
            apiKeyCiphertext: true,
            baseUrl: true,
            model: true,
            updatedAt: true,
          },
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
      return this.box.open(ciphertext, SEAL_CONTEXT);
    } catch (error) {
      if (error instanceof SecretBoxError) return null;
      throw error;
    }
  }

  private stateFromRow(row: StoredSettingsRow | null): AiSettingsState {
    const ciphertext = row?.apiKeyCiphertext ?? null;
    const apiKeySet = ciphertext !== null && this.openKey(ciphertext) !== null;
    const baseUrl = row?.baseUrl ?? null;
    const provider =
      row && isAiProvider(row.provider)
        ? row.provider
        : aiProviderOf(baseUrl ?? undefined);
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
