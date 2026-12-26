import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { QuotaService } from '../auth/quota.service';
import { CrossTenantAccess } from '../common/tenancy/cross-tenant-access';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { SECRET_BOX } from '../store-connect/secret-box.provider';
import { stubAiClient } from './ai-client.fixture';
import { AiGateway } from './ai-gateway.service';
import { AiModule } from './ai.module';
import { AI_CLIENT_RESOLVER } from './openai.client';

const buildModule = (
  config: Record<string, unknown>,
  override?: ReturnType<typeof stubAiClient> | null,
) => {
  @Global()
  @Module({
    providers: [
      {
        provide: ConfigService,
        useValue: { get: (key: string) => config[key] },
      },
      {
        provide: PrismaService,
        useValue: {
          aiSettings: { findUnique: jest.fn().mockResolvedValue(null) },
        },
      },
      {
        provide: CrossTenantAccess,
        useValue: {
          becauseThisWorkIsNotOwnedByOneWorkspace: (
            _justification: string,
            work: () => Promise<unknown>,
          ) => work(),
        },
      },
      { provide: SECRET_BOX, useValue: null },
      { provide: WorkspaceContext, useValue: {} },
      { provide: QuotaService, useValue: {} },
    ],
    exports: [
      ConfigService,
      PrismaService,
      CrossTenantAccess,
      SECRET_BOX,
      WorkspaceContext,
      QuotaService,
    ],
  })
  class StubGlobalsModule {}

  const builder = Test.createTestingModule({
    imports: [StubGlobalsModule, AiModule],
  });
  if (override !== undefined) {
    builder.overrideProvider(AI_CLIENT_RESOLVER).useValue(() => override);
  }
  return builder.compile();
};

describe('AiModule', () => {
  it('exports the gateway and keeps the openai client private', () => {
    const exported: unknown = Reflect.getMetadata('exports', AiModule);
    expect(exported).toEqual([AiGateway]);
  });

  it('resolves the AI client per call from ConfigService', async () => {
    const values: Record<string, unknown> = {
      OPENAI_API_KEY: undefined,
      OPENAI_BASE_URL: undefined,
      AI_MODEL: 'gpt-4.1-mini',
      AI_MAX_OUTPUT_TOKENS: 4000,
    };
    const moduleRef = await buildModule(values);

    const gateway = moduleRef.get(AiGateway);
    expect(gateway.configured).toBe(false);
    expect(gateway.model).toBeNull();

    values.OPENAI_API_KEY = 'sk-test';
    values.AI_MODEL = 'gpt-4o';
    expect(gateway.configured).toBe(true);
    expect(gateway.model).toBe('gpt-4o');

    values.AI_MODEL = 'llama3';
    values.OPENAI_BASE_URL = 'http://localhost:11434/v1';
    expect(gateway.model).toBe('llama3');
    expect(gateway.provider).toBe('compatible');
  });

  it('uses an overridden AI_CLIENT_RESOLVER when provided', async () => {
    const client = stubAiClient(jest.fn(), 'override-model', 'openai');
    const moduleRef = await buildModule({}, client);

    const gateway = moduleRef.get(AiGateway);
    expect(gateway.configured).toBe(true);
    expect(gateway.model).toBe('override-model');
  });
});
