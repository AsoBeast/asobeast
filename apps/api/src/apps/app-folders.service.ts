import {
  BadRequestException,
  ConflictException,
  forwardRef,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AppDetail, AppFolder } from '@asobeast/shared';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { isForeignKeyViolation } from '../prisma/foreign-key-violation';
import { PrismaService } from '../prisma/prisma.service';
import { toAppFolder } from './apps.mapper';
import { AppsService } from './apps.service';
import { AssignAppFolderDto } from './dto/assign-app-folder.dto';
import { CreateAppFolderDto } from './dto/create-app-folder.dto';
import { UpdateAppFolderDto } from './dto/update-app-folder.dto';

@Injectable()
export class AppFoldersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspace: WorkspaceContext,
    @Inject(forwardRef(() => AppsService))
    private readonly apps: AppsService,
  ) {}

  async list(): Promise<AppFolder[]> {
    const folders = await this.prisma.appFolder.findMany({
      select: {
        id: true,
        name: true,
        createdAt: true,
        _count: { select: { apps: true } },
      },
      orderBy: { name: 'asc' },
    });
    return folders.map(toAppFolder);
  }

  async create(dto: CreateAppFolderDto): Promise<AppFolder> {
    const name = dto.name.trim();
    const existing = await this.prisma.appFolder.findFirst({
      where: { name },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictException('A folder with that name already exists');
    }
    const folder = await this.prisma.appFolder.create({
      data: {
        workspaceId: this.workspace.require('an app folder'),
        name,
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
        _count: { select: { apps: true } },
      },
    });
    return toAppFolder(folder);
  }

  async rename(id: string, dto: UpdateAppFolderDto): Promise<AppFolder> {
    const folder = await this.prisma.appFolder.findFirst({
      where: { id },
      select: { id: true, name: true },
    });
    if (!folder) {
      throw new NotFoundException(`App folder ${id} not found`);
    }
    const name = dto.name.trim();
    if (name !== folder.name) {
      const conflict = await this.prisma.appFolder.findFirst({
        where: { name, id: { not: id } },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictException('A folder with that name already exists');
      }
    }
    const updated = await this.prisma.appFolder.update({
      where: { id },
      data: { name },
      select: {
        id: true,
        name: true,
        createdAt: true,
        _count: { select: { apps: true } },
      },
    });
    return toAppFolder(updated);
  }

  async delete(id: string): Promise<void> {
    const folder = await this.prisma.appFolder.findFirst({
      where: { id },
      select: { id: true },
    });
    if (!folder) {
      throw new NotFoundException(`App folder ${id} not found`);
    }
    await this.prisma
      .withTransaction(async (tx) => {
        await tx.app.updateMany({
          where: { folderId: id },
          data: { folderId: null },
        });
        await tx.appFolder.delete({
          where: { id },
        });
      })
      .catch(
        rethrowForeignKey(
          () =>
            new ConflictException(
              'An app moved into this folder while it was being deleted. Try again.',
            ),
        ),
      );
  }

  async assignFolder(
    appId: string,
    dto: AssignAppFolderDto,
  ): Promise<AppDetail> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: { id: true, isCompetitor: true, groupId: true },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    if (app.isCompetitor) {
      throw new BadRequestException('Competitors cannot be placed in a folder');
    }
    if (dto.folderId !== null && dto.folderId !== undefined) {
      const folder = await this.prisma.appFolder.findFirst({
        where: { id: dto.folderId },
        select: { id: true },
      });
      if (!folder) {
        throw new NotFoundException(`App folder ${dto.folderId} not found`);
      }
    }
    const folderId = dto.folderId ?? null;
    await this.prisma
      .withTransaction(async (tx) => {
        if (app.groupId) {
          await tx.app.updateMany({
            where: { groupId: app.groupId },
            data: { folderId },
          });
        } else {
          await tx.app.update({
            where: { id: app.id },
            data: { folderId },
          });
        }
      })
      .catch(
        rethrowForeignKey(
          () => new NotFoundException(`App folder ${folderId} not found`),
        ),
      );
    return this.apps.detail(app.id);
  }
}

const rethrowForeignKey =
  (refusal: () => Error) =>
  (error: unknown): never => {
    throw isForeignKeyViolation(error) ? refusal() : error;
  };
