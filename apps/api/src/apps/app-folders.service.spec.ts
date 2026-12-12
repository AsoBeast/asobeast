import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { WorkspaceContext } from '../common/tenancy/workspace-context';
import type { PrismaService } from '../prisma/prisma.service';
import { AppFoldersService } from './app-folders.service';
import type { AppsService } from './apps.service';

const foreignKeyViolation = () =>
  new Prisma.PrismaClientKnownRequestError(
    'Foreign key constraint violated on the constraint: `App_folderId_workspaceId_fkey`',
    { code: 'P2003', clientVersion: '7.10.0' },
  );

describe('AppFoldersService', () => {
  let service: AppFoldersService;
  let prisma: jest.Mocked<PrismaService>;
  let workspace: jest.Mocked<WorkspaceContext>;
  let apps: jest.Mocked<AppsService>;
  let requireWorkspace: jest.Mock;
  let appDetail: jest.Mock;

  beforeEach(() => {
    prisma = {
      appFolder: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        delete: jest.fn(),
      },
      app: {
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      withTransaction: jest
        .fn()
        .mockImplementation((fn: (tx: unknown) => unknown) => fn(prisma)),
    } as unknown as jest.Mocked<PrismaService>;

    requireWorkspace = jest.fn().mockReturnValue('ws_1');
    workspace = {
      require: requireWorkspace,
    } as unknown as jest.Mocked<WorkspaceContext>;

    appDetail = jest.fn().mockResolvedValue({ id: 'app_1', name: 'App 1' });
    apps = {
      detail: appDetail,
    } as unknown as jest.Mocked<AppsService>;

    service = new AppFoldersService(prisma, workspace, apps);
  });

  describe('list', () => {
    it('returns folders ordered by name with app count', async () => {
      (prisma.appFolder.findMany as jest.Mock).mockResolvedValue([
        {
          id: 'fld_1',
          name: 'Games',
          createdAt: new Date('2026-11-20T10:00:00.000Z'),
          _count: { apps: 2 },
        },
        {
          id: 'fld_2',
          name: 'Utilities',
          createdAt: new Date('2026-11-20T11:00:00.000Z'),
          _count: { apps: 5 },
        },
      ]);

      const result = await service.list();

      expect(result).toEqual([
        {
          id: 'fld_1',
          name: 'Games',
          appCount: 2,
          createdAt: '2026-11-20T10:00:00.000Z',
        },
        {
          id: 'fld_2',
          name: 'Utilities',
          appCount: 5,
          createdAt: '2026-11-20T11:00:00.000Z',
        },
      ]);
      expect(prisma.appFolder.findMany).toHaveBeenCalledWith({
        select: {
          id: true,
          name: true,
          createdAt: true,
          _count: { select: { apps: true } },
        },
        orderBy: { name: 'asc' },
      });
    });
  });

  describe('create', () => {
    it('creates a trimmed folder when name is unique', async () => {
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue(null);
      (prisma.appFolder.create as jest.Mock).mockResolvedValue({
        id: 'fld_new',
        name: 'Productivity',
        createdAt: new Date('2026-11-20T12:00:00.000Z'),
        _count: { apps: 0 },
      });

      const result = await service.create({ name: '  Productivity  ' });

      expect(requireWorkspace).toHaveBeenCalledWith('an app folder');
      expect(prisma.appFolder.create).toHaveBeenCalledWith({
        data: {
          workspaceId: 'ws_1',
          name: 'Productivity',
        },
        select: {
          id: true,
          name: true,
          createdAt: true,
          _count: { select: { apps: true } },
        },
      });
      expect(result).toEqual({
        id: 'fld_new',
        name: 'Productivity',
        appCount: 0,
        createdAt: '2026-11-20T12:00:00.000Z',
      });
    });

    it('refuses a duplicate folder name with ConflictException', async () => {
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue({
        id: 'existing',
      });

      await expect(service.create({ name: 'Existing' })).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('rename', () => {
    it('renames a folder when name is not taken', async () => {
      (prisma.appFolder.findFirst as jest.Mock)
        .mockResolvedValueOnce({ id: 'fld_1', name: 'Old' })
        .mockResolvedValueOnce(null);
      (prisma.appFolder.update as jest.Mock).mockResolvedValue({
        id: 'fld_1',
        name: 'New Name',
        createdAt: new Date('2026-11-20T12:00:00.000Z'),
        _count: { apps: 1 },
      });

      const result = await service.rename('fld_1', { name: '  New Name  ' });

      expect(result.name).toBe('New Name');
      expect(prisma.appFolder.update).toHaveBeenCalledWith({
        where: { id: 'fld_1' },
        data: { name: 'New Name' },
        select: {
          id: true,
          name: true,
          createdAt: true,
          _count: { select: { apps: true } },
        },
      });
    });

    it('throws NotFoundException when folder does not exist', async () => {
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.rename('missing', { name: 'New' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses rename if conflicting name belongs to another folder', async () => {
      (prisma.appFolder.findFirst as jest.Mock)
        .mockResolvedValueOnce({ id: 'fld_1', name: 'Old' })
        .mockResolvedValueOnce({ id: 'fld_other' });

      await expect(
        service.rename('fld_1', { name: 'Other' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('delete', () => {
    it('detaches apps and deletes folder in a transaction', async () => {
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue({
        id: 'fld_1',
      });

      await service.delete('fld_1');

      expect(prisma.withTransaction).toHaveBeenCalled();
      expect(prisma.app.updateMany).toHaveBeenCalledWith({
        where: { folderId: 'fld_1' },
        data: { folderId: null },
      });
      expect(prisma.appFolder.delete).toHaveBeenCalledWith({
        where: { id: 'fld_1' },
      });
    });

    it('throws NotFoundException if folder does not exist', async () => {
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(service.delete('missing')).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('answers a conflict when an app moves into the folder while it is deleted', async () => {
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue({
        id: 'fld_1',
      });
      (prisma.appFolder.delete as jest.Mock).mockRejectedValue(
        foreignKeyViolation(),
      );

      await expect(service.delete('fld_1')).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('assignFolder', () => {
    it('throws NotFoundException if app not found', async () => {
      (prisma.app.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.assignFolder('missing', { folderId: 'fld_1' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('refuses to place a competitor app in a folder', async () => {
      (prisma.app.findFirst as jest.Mock).mockResolvedValue({
        id: 'app_comp',
        isCompetitor: true,
        groupId: null,
      });

      await expect(
        service.assignFolder('app_comp', { folderId: 'fld_1' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException if target folder does not exist', async () => {
      (prisma.app.findFirst as jest.Mock).mockResolvedValue({
        id: 'app_1',
        isCompetitor: false,
        groupId: null,
      });
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue(null);

      await expect(
        service.assignFolder('app_1', { folderId: 'missing_folder' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('answers not found when the folder is deleted while the app moves into it', async () => {
      (prisma.app.findFirst as jest.Mock).mockResolvedValue({
        id: 'app_1',
        isCompetitor: false,
        groupId: null,
      });
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue({
        id: 'fld_1',
      });
      (prisma.app.update as jest.Mock).mockRejectedValue(foreignKeyViolation());

      await expect(
        service.assignFolder('app_1', { folderId: 'fld_1' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('assigns single app to folder when unlinked', async () => {
      (prisma.app.findFirst as jest.Mock).mockResolvedValue({
        id: 'app_1',
        isCompetitor: false,
        groupId: null,
      });
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue({
        id: 'fld_1',
      });

      const result = await service.assignFolder('app_1', { folderId: 'fld_1' });

      expect(prisma.app.update).toHaveBeenCalledWith({
        where: { id: 'app_1' },
        data: { folderId: 'fld_1' },
      });
      expect(appDetail).toHaveBeenCalledWith('app_1');
      expect(result.id).toBe('app_1');
    });

    it('moves linked apps together to the same folder', async () => {
      (prisma.app.findFirst as jest.Mock).mockResolvedValue({
        id: 'app_ios',
        isCompetitor: false,
        groupId: 'grp_1',
      });
      (prisma.appFolder.findFirst as jest.Mock).mockResolvedValue({
        id: 'fld_1',
      });

      await service.assignFolder('app_ios', { folderId: 'fld_1' });

      expect(prisma.app.updateMany).toHaveBeenCalledWith({
        where: { groupId: 'grp_1' },
        data: { folderId: 'fld_1' },
      });
      expect(appDetail).toHaveBeenCalledWith('app_ios');
    });

    it('unlinks app from folder when folderId is null', async () => {
      (prisma.app.findFirst as jest.Mock).mockResolvedValue({
        id: 'app_1',
        isCompetitor: false,
        groupId: null,
      });

      await service.assignFolder('app_1', { folderId: null });

      expect(prisma.app.update).toHaveBeenCalledWith({
        where: { id: 'app_1' },
        data: { folderId: null },
      });
    });
  });
});
