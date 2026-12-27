import { freeTurns } from '../keyword-load/keyword-turns.fixture';
import { PrismaService } from '../prisma/prisma.service';
import { ProxyEgress } from '../store-providers/egress/proxy-egress.service';
import { StoreProviderRegistry } from '../store-providers/store-provider.registry';
import { CompetitorSuggestionsService } from './competitor-suggestions.service';
import { CompetitorsService } from './competitors.service';

describe('CompetitorSuggestionsService', () => {
  it('gives its keyword turn back before it waits for the store', async () => {
    const steps: string[] = [];
    const { during, turns } = freeTurns();
    during.mockImplementationOnce(async (appId, load) => {
      const loaded = await load();
      steps.push(`read ${appId}`);
      return loaded;
    });
    const spend = jest.fn(() => {
      steps.push('asked the store');
      return Promise.reject(new Error('stop'));
    });
    const service = new CompetitorSuggestionsService(
      {
        app: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'app-1',
            store: 'APP_STORE',
            storeAppId: '1',
            country: 'us',
            defaultLocalization: null,
            competitors: [],
          }),
        },
      } as unknown as PrismaService,
      {
        discovery: jest.fn().mockResolvedValue({ windowDays: 30, items: [] }),
      } as unknown as CompetitorsService,
      {} as unknown as StoreProviderRegistry,
      {} as unknown as ProxyEgress,
      turns,
    );

    await expect(service.suggest('app-1', spend)).rejects.toThrow('stop');

    expect(steps).toEqual(['read app-1', 'asked the store']);
  });

  it('reads everything it needs of its own before it spends a lookup', async () => {
    const { turns } = freeTurns();
    const spend = jest.fn().mockResolvedValue(undefined);
    const app = {
      id: 'app-1',
      store: 'GOOGLE_PLAY',
      storeAppId: 'com.acme.notes',
      country: 'us',
      defaultLocalization: null,
      competitors: [],
    };
    const service = new CompetitorSuggestionsService(
      {
        app: { findFirst: jest.fn().mockResolvedValue(app) },
        appSnapshot: {
          findFirst: jest.fn().mockRejectedValue(new Error('database gone')),
          findMany: jest.fn().mockRejectedValue(new Error('database gone')),
        },
      } as unknown as PrismaService,
      {
        discovery: jest.fn().mockResolvedValue({ windowDays: 30, items: [] }),
      } as unknown as CompetitorsService,
      {} as unknown as StoreProviderRegistry,
      { through: jest.fn().mockResolvedValue([]) } as unknown as ProxyEgress,
      turns,
    );

    await expect(service.suggest('app-1', spend)).rejects.toThrow(
      'database gone',
    );

    expect(spend).not.toHaveBeenCalled();
  });
});
