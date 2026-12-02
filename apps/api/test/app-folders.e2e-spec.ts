import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { PrismaClient, Store } from '@prisma/client';
import { AppDetail, AppFolder, AppListItem } from '@asobeast/shared';
import { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DEFAULT_WORKSPACE_ID } from '../src/common/tenancy/default-workspace';
import { StoreProviderRegistry } from '../src/store-providers/store-provider.registry';
import { seedWorkspace } from './helpers/api-tokens';
import { ownerAgent, useCookies } from './helpers/session';
import { testDb } from './helpers/test-db';
import { obliterateQueues, pauseQueues } from './obliterate-queues';

describe('App folders (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaClient;
  let api: Awaited<ReturnType<typeof ownerAgent>>;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(StoreProviderRegistry)
      .useValue({
        get: jest.fn().mockReturnValue({
          app: jest.fn(),
          search: jest.fn(),
          reviews: jest.fn(),
        }),
      })
      .compile();

    app = moduleFixture.createNestApplication();
    useCookies(app);
    await app.init();
    await pauseQueues(app);

    prisma = testDb();
    await seedWorkspace(prisma, DEFAULT_WORKSPACE_ID, 'Default');
    api = await ownerAgent(app);
  });

  afterAll(async () => {
    try {
      await prisma.app.deleteMany({});
      await prisma.appGroup.deleteMany({});
      await prisma.appFolder.deleteMany({});
    } finally {
      await prisma.$disconnect();
      await obliterateQueues(app);
      await app.close();
    }
  });

  it('performs CRUD operations on folders', async () => {
    const createRes = await api
      .post('/app-folders')
      .send({ name: 'Utilities' })
      .expect(201);

    const folder = createRes.body as AppFolder;
    expect(folder.name).toBe('Utilities');
    expect(folder.appCount).toBe(0);
    expect(folder.id).toBeDefined();

    await api.post('/app-folders').send({ name: 'Utilities' }).expect(409);

    const listRes = await api.get('/app-folders').expect(200);
    const folders = listRes.body as AppFolder[];
    expect(folders.some((f) => f.id === folder.id)).toBe(true);

    const updateRes = await api
      .patch(`/app-folders/${folder.id}`)
      .send({ name: 'Productivity' })
      .expect(200);

    const updated = updateRes.body as AppFolder;
    expect(updated.name).toBe('Productivity');

    await api.delete(`/app-folders/${folder.id}`).expect(204);

    const listAfterDelete = await api.get('/app-folders').expect(200);
    expect(
      (listAfterDelete.body as AppFolder[]).some((f) => f.id === folder.id),
    ).toBe(false);
  });

  it('assigns apps to folders and moves linked apps together', async () => {
    const folderRes = await api
      .post('/app-folders')
      .send({ name: 'Games' })
      .expect(201);
    const folder = folderRes.body as AppFolder;

    const group = await prisma.appGroup.create({
      data: { workspaceId: DEFAULT_WORKSPACE_ID, name: 'Cross Store Group' },
    });

    const iosApp = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '111111111',
        country: 'us',
        name: 'iOS Game',
        groupId: group.id,
      },
    });

    const playApp = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.GOOGLE_PLAY,
        storeAppId: 'com.game.play',
        country: 'us',
        name: 'Play Game',
        groupId: group.id,
      },
    });

    const competitorApp = await prisma.app.create({
      data: {
        workspaceId: DEFAULT_WORKSPACE_ID,
        store: Store.APP_STORE,
        storeAppId: '999999999',
        country: 'us',
        name: 'Rival Game',
        isCompetitor: true,
        primaryAppId: iosApp.id,
      },
    });

    await api
      .put(`/apps/${competitorApp.id}/folder`)
      .send({ folderId: folder.id })
      .expect(400);

    await api
      .put(`/apps/${iosApp.id}/folder`)
      .send({ folderId: 'non_existent_folder_id' })
      .expect(404);

    const assignRes = await api
      .put(`/apps/${iosApp.id}/folder`)
      .send({ folderId: folder.id })
      .expect(200);

    const detail = assignRes.body as AppDetail;
    expect(detail.folderId).toBe(folder.id);

    const updatedPlay = await prisma.app.findUniqueOrThrow({
      where: { id: playApp.id },
    });
    expect(updatedPlay.folderId).toBe(folder.id);

    const listRes = await api.get('/apps').expect(200);
    const listApps = listRes.body as AppListItem[];
    const iosListItem = listApps.find((a) => a.id === iosApp.id);
    expect(iosListItem?.folderId).toBe(folder.id);

    await api
      .put(`/apps/${playApp.id}/folder`)
      .send({ folderId: null })
      .expect(200);

    const unlinkedIos = await prisma.app.findUniqueOrThrow({
      where: { id: iosApp.id },
    });
    const unlinkedPlay = await prisma.app.findUniqueOrThrow({
      where: { id: playApp.id },
    });
    expect(unlinkedIos.folderId).toBeNull();
    expect(unlinkedPlay.folderId).toBeNull();
  });
});
