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
      {
        whenFree: jest.fn((_reach: unknown, work: () => unknown) => work()),
      } as unknown as ProxyEgress,
      turns,
    );

    await expect(service.suggest('app-1', spend)).rejects.toThrow('stop');

    expect(steps).toEqual(['read app-1', 'asked the store']);
  });
});
