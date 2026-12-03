import { ConflictException } from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import type { SecretBox } from '../common/crypto/secret-box';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import { AppLocalizationsService } from './app-localizations.service';
import { STORE_IMPORT_NEEDED } from './keyword-field-managed';
import type { KeywordFieldWriter } from './keyword-field-writer';
import type { LocalizationCapturePending } from './localization-capture-pending';

const uniqueViolation = () =>
  new Prisma.PrismaClientKnownRequestError('unique', {
    code: 'P2002',
    clientVersion: '7.8.0',
  });

const APP = {
  id: 'app_1',
  workspaceId: 'ws_1',
  store: Store.APP_STORE,
  country: 'us',
  defaultLocalization: 'en-US',
  storeAppId: '123',
  isCompetitor: false,
};

const build = ({
  create = jest.fn().mockResolvedValue({}),
  connection = { id: 'conn_1' } as { id: string } | null,
}: {
  create?: jest.Mock;
  connection?: { id: string } | null;
} = {}) => {
  const prisma = {
    app: { findFirst: jest.fn().mockResolvedValue(APP) },
    keywordFieldSync: {
      findFirst: jest.fn().mockResolvedValue(null),
      create,
    },
    storeConnection: { findFirst: jest.fn().mockResolvedValue(connection) },
  } as unknown as PrismaService;
  const workspace = { require: () => 'ws_1' } as unknown as WorkspaceContext;
  return new AppLocalizationsService(
    prisma,
    {} as KeywordFieldWriter,
    workspace,
    {} as LocalizationCapturePending,
    {} as SecretBox,
  );
};

describe('AppLocalizationsService.follow', () => {
  it('starts following an available app', async () => {
    const create = jest.fn().mockResolvedValue({});

    await expect(build({ create }).follow('app_1')).resolves.toBe('started');
    expect(create).toHaveBeenCalledWith({
      data: { appId: 'app_1', workspaceId: 'ws_1' },
    });
  });

  it('reports following when a racing request created the row first', async () => {
    const create = jest.fn().mockRejectedValue(uniqueViolation());

    await expect(build({ create }).follow('app_1')).resolves.toBe('following');
  });

  it('passes on any other write failure', async () => {
    const create = jest.fn().mockRejectedValue(new Error('db down'));

    await expect(build({ create }).follow('app_1')).rejects.toThrow('db down');
  });
});

describe('AppLocalizationsService.requireImportConnection', () => {
  it('passes with an active App Store Connect connection', async () => {
    await expect(build().requireImportConnection()).resolves.toBeUndefined();
  });

  it('refuses without an active App Store Connect connection', async () => {
    const refusal = build({ connection: null }).requireImportConnection();

    await expect(refusal).rejects.toBeInstanceOf(ConflictException);
    await expect(refusal).rejects.toThrow(STORE_IMPORT_NEEDED);
  });
});
