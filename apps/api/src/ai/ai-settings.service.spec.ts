import { randomBytes } from 'node:crypto';
import { BadRequestException, ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SecretBox } from '../common/crypto/secret-box';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { stubAiClient } from './ai-client.fixture';
import {
  AI_ENCRYPTION_REQUIRED_MESSAGE,
  AI_SETTINGS_LOCKED_MESSAGE,
  AiSettingsService,
} from './ai-settings.service';
import { AiRequestError } from './openai.client';

interface StoredRow {
  provider: string;
  apiKeyCiphertext: string | null;
  baseUrl: string | null;
  model: string | null;
  updatedAt: Date;
}

const makeHarness = (options?: {
  env?: Partial<Record<keyof Env, unknown>>;
  box?: SecretBox | null;
  initial?: StoredRow | null;
}) => {
  let row: StoredRow | null = options?.initial ?? null;
  const env: Record<string, unknown> = {
    OPENAI_API_KEY: undefined,
    OPENAI_BASE_URL: undefined,
    AI_MODEL: 'gpt-5.6-luna',
    AI_MODEL_FROM_ENV: false,
    AI_MAX_OUTPUT_TOKENS: 4096,
    ...options?.env,
  };
  const config = {
    get: (key: string) => env[key],
  } as unknown as ConfigService<Env, true>;
  const findUnique = jest.fn().mockImplementation(() => Promise.resolve(row));
  const upsert = jest
    .fn()
    .mockImplementation(
      (args: {
        create: Omit<StoredRow, 'updatedAt'>;
        update: Omit<StoredRow, 'updatedAt'>;
      }) => {
        row = {
          ...args.update,
          updatedAt: new Date('2026-12-20T00:00:00Z'),
        };
        return Promise.resolve(row);
      },
    );
  const update = jest
    .fn()
    .mockImplementation((args: { data: { apiKeyCiphertext: string } }) => {
      if (!row) return Promise.resolve(null);
      row = { ...row, apiKeyCiphertext: args.data.apiKeyCiphertext };
      return Promise.resolve(row);
    });
  const prisma = {
    aiSettings: { findUnique, upsert, update },
    withTransaction: jest
      .fn()
      .mockImplementation((work: (tx: unknown) => Promise<unknown>) =>
        work({
          $executeRaw: jest.fn().mockResolvedValue(1),
          aiSettings: { findUnique, upsert, update },
        }),
      ),
  } as unknown as PrismaService;
  const crossTenant = {
    becauseThisWorkIsNotOwnedByOneWorkspace: jest
      .fn()
      .mockImplementation((_why: string, work: () => Promise<unknown>) =>
        work(),
      ),
  } as unknown as CrossTenantAccess;
  const box =
    options?.box === undefined ? new SecretBox(randomBytes(32)) : options.box;
  const service = new AiSettingsService(config, prisma, crossTenant, box);
  return {
    service,
    prisma,
    findUnique,
    update,
    box,
    env,
    readRow: () => row,
  };
};

describe('AiSettingsService', () => {
  it.each([
    ['OPENAI_API_KEY', { OPENAI_API_KEY: 'sk-env' }],
    ['OPENAI_BASE_URL', { OPENAI_BASE_URL: 'https://openrouter.ai/api/v1' }],
    ['AI_MODEL', { AI_MODEL: 'gpt-4o', AI_MODEL_FROM_ENV: true }],
  ])('locks all settings when %s is set in env', async (_name, override) => {
    const { service } = makeHarness({ env: override });

    const state = await service.getState();
    expect(state.lockedByEnv).toBe(true);
    await expect(service.save({ model: 'gpt-4.1' })).rejects.toThrow(
      new ConflictException(AI_SETTINGS_LOCKED_MESSAGE),
    );
  });

  it.each([
    ['OPENAI_BASE_URL', { OPENAI_BASE_URL: 'https://openrouter.ai/api/v1' }],
    ['AI_MODEL', { AI_MODEL: 'gpt-4o', AI_MODEL_FROM_ENV: true }],
  ])(
    'ignores a stored key when only %s is set in env',
    async (_name, override) => {
      const { service, env } = makeHarness();

      await service.save({ apiKey: 'sk-stored', model: 'gpt-4o-mini' });
      expect(service.resolveClient()?.model).toBe('gpt-4o-mini');

      Object.assign(env, override);
      expect(service.resolveClient()).toBeNull();
    },
  );

  it('logs the decrypt failure warning only once per stored key', async () => {
    const otherBox = new SecretBox(randomBytes(32));
    const currentBox = new SecretBox(randomBytes(32));
    const unopenable = otherBox.seal('sk-old-key', 'ai-settings:default');
    const { service } = makeHarness({
      box: currentBox,
      initial: {
        provider: 'openai',
        apiKeyCiphertext: unopenable,
        baseUrl: null,
        model: 'gpt-4o-mini',
        updatedAt: new Date('2026-12-20T00:00:00Z'),
      },
    });
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    await service.getState();
    expect(service.resolveClient()).toBeNull();
    expect(service.resolveClient()).toBeNull();

    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('refuses saves when STORE_CONNECT_ENCRYPTION_KEY is missing', async () => {
    const { service } = makeHarness({ box: null });

    const state = await service.getState();
    expect(state.encryptionAvailable).toBe(false);
    await expect(service.save({ apiKey: 'sk-db' })).rejects.toThrow(
      new ConflictException(AI_ENCRYPTION_REQUIRED_MESSAGE),
    );
  });

  it('warns in production when saving a key with open registration and no call cap', async () => {
    const { service } = makeHarness({
      env: {
        NODE_ENV: 'production',
        AUTH_ALLOW_REGISTRATION: true,
        BILLING_ENABLED: false,
        AI_CALLS_PER_MONTH: null,
      },
    });
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    await service.save({ apiKey: 'sk-open-reg', model: 'gpt-4o-mini' });

    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('open registration and no AI_CALLS_PER_MONTH'),
    );
    warn.mockRestore();
  });

  it('seals the API key and never returns plaintext', async () => {
    const { service, readRow } = makeHarness();

    const saved = await service.save({
      provider: 'openai',
      apiKey: 'sk-secret-value',
      model: 'gpt-4o-mini',
    });

    expect(saved).toMatchObject({
      provider: 'openai',
      apiKeySet: true,
      baseUrl: null,
      model: 'gpt-4o-mini',
      configured: true,
      lockedByEnv: false,
      encryptionAvailable: true,
    });
    expect(JSON.stringify(saved)).not.toContain('sk-secret-value');
    expect(readRow()?.apiKeyCiphertext).toMatch(/^v1\./);
    expect(readRow()?.apiKeyCiphertext).not.toContain('sk-secret-value');
    expect(service.resolveClient()?.model).toBe('gpt-4o-mini');
  });

  it('rejects a provider that disagrees with the baseUrl', async () => {
    const { service } = makeHarness();

    await expect(
      service.save({
        provider: 'openai',
        baseUrl: 'http://localhost:11434/v1',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('clears the stored key when baseUrl changes without a new key', async () => {
    const { service, readRow } = makeHarness();
    await service.save({
      apiKey: 'sk-first',
      baseUrl: 'https://api.openai.com/v1',
    });

    const updated = await service.save({
      baseUrl: 'http://host.docker.internal:11434/v1',
    });

    expect(updated.apiKeySet).toBe(false);
    expect(updated.configured).toBe(false);
    expect(updated.provider).toBe('compatible');
    expect(readRow()?.apiKeyCiphertext).toBeNull();
    expect(service.resolveClient()).toBeNull();
  });

  it('keeps the stored key when baseUrl does not change', async () => {
    const { service } = makeHarness();
    await service.save({
      apiKey: 'sk-keep',
      baseUrl: 'http://localhost:11434/v1',
    });

    const updated = await service.save({
      baseUrl: 'http://localhost:11434/v1',
      model: 'llama3',
    });

    expect(updated.apiKeySet).toBe(true);
    expect(updated.model).toBe('llama3');
    expect(service.resolveClient()?.model).toBe('llama3');
  });

  it('replaces the stored key when baseUrl changes with a new key', async () => {
    const { service } = makeHarness();
    await service.save({
      apiKey: 'sk-first',
      baseUrl: 'https://api.openai.com/v1',
    });

    const updated = await service.save({
      baseUrl: 'http://localhost:11434/v1',
      apiKey: 'ollama',
    });

    expect(updated.apiKeySet).toBe(true);
    expect(updated.provider).toBe('compatible');
    expect(service.resolveClient()?.provider).toBe('compatible');
  });

  it.each([
    'ftp://example.com/v1',
    'https://user:pass@example.com/v1',
    'https://example.com/v1#frag',
    'not-a-url',
  ])('rejects invalid baseUrl %s', async (baseUrl) => {
    const { service } = makeHarness();

    await expect(service.save({ baseUrl })).rejects.toThrow(
      BadRequestException,
    );
  });

  it('accepts localhost and host.docker.internal base URLs', async () => {
    const { service } = makeHarness();

    const local = await service.save({ baseUrl: 'http://localhost:11434/v1' });
    expect(local.baseUrl).toBe('http://localhost:11434/v1');

    const docker = await service.save({
      baseUrl: 'http://host.docker.internal:11434/v1',
    });
    expect(docker.baseUrl).toBe('http://host.docker.internal:11434/v1');
  });

  it('does not let an older save overwrite a newer committed save in cache', async () => {
    const { service, prisma } = makeHarness();
    let releaseFirst: (() => void) | undefined;
    const realWithTransaction = prisma.withTransaction as jest.Mock;
    const originalImpl = realWithTransaction.getMockImplementation();
    let calls = 0;
    realWithTransaction.mockImplementation(
      async (work: (tx: unknown) => Promise<unknown>) => {
        calls += 1;
        const isFirst = calls === 1;
        const result = await (originalImpl?.(work) as Promise<unknown>);
        if (isFirst) {
          await new Promise<void>((resolve) => {
            releaseFirst = resolve;
          });
        }
        return result;
      },
    );

    const first = service.save({ apiKey: 'sk-first', model: 'gpt-4o-mini' });
    await Promise.resolve();
    await Promise.resolve();
    const second = service.save({ apiKey: 'sk-second', model: 'gpt-4.1' });
    await second;
    releaseFirst?.();
    await first;

    expect(service.resolveClient()?.model).toBe('gpt-4.1');
  });

  it('does not let an older read overwrite a completed save', async () => {
    const { service, findUnique } = makeHarness();
    let resolveRead: ((value: StoredRow | null) => void) | undefined;
    findUnique.mockImplementationOnce(
      () =>
        new Promise<StoredRow | null>((resolve) => {
          resolveRead = resolve;
        }),
    );

    const pendingState = service.getState();
    await service.save({ apiKey: 'sk-new', model: 'gpt-4.1' });
    resolveRead?.(null);
    await pendingState;

    expect(service.resolveClient()?.model).toBe('gpt-4.1');
  });

  it('reseals a stored key sealed with the previous encryption key', async () => {
    const previousKey = randomBytes(32);
    const currentKey = randomBytes(32);
    const oldBox = new SecretBox(previousKey);
    const rotatedBox = new SecretBox(currentKey, previousKey);
    const oldCiphertext = oldBox.seal('sk-rotated', 'ai-settings:default');
    const { service, readRow, update } = makeHarness({
      box: rotatedBox,
      initial: {
        provider: 'openai',
        apiKeyCiphertext: oldCiphertext,
        baseUrl: null,
        model: 'gpt-4o-mini',
        updatedAt: new Date('2026-12-20T00:00:00Z'),
      },
    });

    const state = await service.getState();
    const updatedCiphertext = readRow()?.apiKeyCiphertext;
    expect(state.apiKeySet).toBe(true);
    expect(update).toHaveBeenCalledTimes(1);
    expect(updatedCiphertext).not.toBe(oldCiphertext);
    expect(
      updatedCiphertext ? rotatedBox.isCurrent(updatedCiphertext) : false,
    ).toBe(true);
  });

  it('recovers after a failed startup load when resolved later', async () => {
    const box = new SecretBox(randomBytes(32));
    const stored: StoredRow = {
      provider: 'openai',
      apiKeyCiphertext: box.seal('sk-after-recovery', 'ai-settings:default'),
      baseUrl: null,
      model: 'gpt-4o-mini',
      updatedAt: new Date('2026-12-20T00:00:00Z'),
    };
    const { service, findUnique } = makeHarness({ box, initial: stored });
    findUnique.mockRejectedValueOnce(new Error('db down'));

    await service.onModuleInit();
    service.onModuleDestroy();
    expect(service.resolveClient()).toBeNull();
    await Promise.resolve();
    await Promise.resolve();

    expect(service.resolveClient()?.model).toBe('gpt-4o-mini');
  });

  it('returns uncharged test connection results and checks the answer shape', async () => {
    const { service } = makeHarness();
    expect(await service.testConnection()).toEqual({
      ok: false,
      provider: null,
      model: null,
      error: 'AI is not configured.',
    });

    const structured = jest.fn().mockResolvedValue({
      output: { ok: true },
      usage: null,
    });
    jest
      .spyOn(service, 'resolveClient')
      .mockReturnValue(stubAiClient(structured, 'gpt-4o-mini', 'openai'));

    expect(await service.testConnection()).toEqual({
      ok: true,
      provider: 'openai',
      model: 'gpt-4o-mini',
      error: null,
    });

    structured.mockResolvedValueOnce({
      output: { status: 'done' },
      usage: null,
    });
    expect(await service.testConnection()).toEqual({
      ok: false,
      provider: 'openai',
      model: 'gpt-4o-mini',
      error: 'AI connection test returned an unexpected answer.',
    });

    structured.mockRejectedValueOnce(new AiRequestError('Bad key.', false));
    expect(await service.testConnection()).toEqual({
      ok: false,
      provider: 'openai',
      model: 'gpt-4o-mini',
      error: 'Bad key.',
    });
  });
});
