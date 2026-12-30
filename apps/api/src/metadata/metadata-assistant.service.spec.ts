import { BadRequestException, ConflictException } from '@nestjs/common';
import { TrackedKeywordItem } from '@asobeast/shared';
import { aiCompletion } from '../ai/ai-completion.fixture';
import { buildAi } from '../ai/ai-gateway.fixture';
import { AiGateway } from '../ai/ai-gateway.service';
import { AiStructuredRequest } from '../ai/openai.client';
import { freeTurns } from '../keyword-load/keyword-turns.fixture';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { MetadataAssistantService } from './metadata-assistant.service';
import { SYSTEM_PROMPT } from './metadata-drafts';
import { MetadataService } from './metadata.service';

const { during, turns } = freeTurns();

const gateway = (ai: ReturnType<typeof buildAi>) => ai as unknown as AiGateway;

const appStoreService = (
  spend: jest.Mock,
  audit = jest.fn().mockResolvedValue({ fields: [], coverage: [] }),
  tracked: TrackedKeywordItem[] = [],
  competitors: { name: string; snapshots: { title: string }[] }[] = [],
  store: 'APP_STORE' | 'GOOGLE_PLAY' = 'APP_STORE',
  price: number | null = null,
) =>
  new MetadataAssistantService(
    gateway(buildAi(spend)),
    {
      app: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'app-1',
          store,
          country: 'us',
          name: 'Where Am I',
          storeAppId: 'com.garena.free',
        }),
        findMany: jest.fn().mockResolvedValue(competitors),
      },
      appSnapshot: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ raw: { developer: 'Free Fire Studio' }, price }),
      },
      keywordField: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ localization: 'es-MX', phrases: ['habito'] }]),
      },
    } as unknown as PrismaService,
    {
      keywordCountries: jest
        .fn()
        .mockResolvedValue([{ country: 'us', keywordCount: 1 }]),
      listTracked: jest.fn(
        (
          _appId: string,
          _sort: undefined,
          _country: string,
          options?: { brandFacts?: boolean },
        ) =>
          Promise.resolve(
            options?.brandFacts
              ? tracked
              : tracked.map((item) => ({ ...item, keywordClass: undefined })),
          ),
      ),
    } as unknown as KeywordsService,
    { audit } as unknown as MetadataService,
    turns,
  );

describe('MetadataAssistantService', () => {
  const deps = [
    {} as unknown as PrismaService,
    {} as unknown as KeywordsService,
    {} as unknown as MetadataService,
    turns,
  ] as const;

  it('reports unconfigured and rejects generate without a client', async () => {
    const service = new MetadataAssistantService(
      gateway(buildAi(undefined, false)),
      ...deps,
    );
    expect(service.status()).toEqual({ configured: false, model: null });
    await expect(service.generate('app-1', {}, 'usr_1')).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('reports configured with the model name', () => {
    const service = new MetadataAssistantService(gateway(buildAi()), ...deps);
    expect(service.status()).toEqual({ configured: true, model: 'gpt-4o' });
  });

  it('refuses a localization for a google play app before reading anything', async () => {
    const spend = jest.fn();
    const findFirst = jest.fn().mockResolvedValue({
      id: 'app-gp',
      store: 'GOOGLE_PLAY',
      country: 'de',
      name: 'Tomato Clock',
    });
    const keywordCountries = jest.fn();
    const audit = jest.fn();
    const service = new MetadataAssistantService(
      gateway(buildAi(spend)),
      { app: { findFirst } } as unknown as PrismaService,
      { keywordCountries } as unknown as KeywordsService,
      { audit } as unknown as MetadataService,
      turns,
    );

    await expect(
      service.generate('app-gp', { localization: 'es-MX' }, 'usr_1'),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(keywordCountries).not.toHaveBeenCalled();
    expect(audit).not.toHaveBeenCalled();
    expect(spend).not.toHaveBeenCalled();
  });

  it('tells a localized draft the keyword field saved for its localization', async () => {
    const spend = jest.fn().mockRejectedValue(new Error('stop'));

    await expect(
      appStoreService(spend).generate(
        'app-1',
        { localization: 'es-MX' },
        'usr_1',
      ),
    ).rejects.toThrow('stop');
    expect(JSON.stringify(spend.mock.calls[0])).toContain(
      'Keyword field already saved for Spanish (Mexico): habito.',
    );
  });

  it('names the home storefront as a reader of a home localization it does not list', async () => {
    const spend = jest.fn().mockRejectedValue(new Error('stop'));
    const service = new MetadataAssistantService(
      gateway(buildAi(spend)),
      {
        app: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'app-1',
            store: 'APP_STORE',
            country: 'de',
            defaultLocalization: 'en-US',
            name: 'Family Lab',
          }),
          findMany: jest.fn().mockResolvedValue([]),
        },
        appSnapshot: { findFirst: jest.fn().mockResolvedValue(null) },
        keywordField: { findMany: jest.fn().mockResolvedValue([]) },
      } as unknown as PrismaService,
      {
        keywordCountries: jest
          .fn()
          .mockResolvedValue([{ country: 'de', keywordCount: 1 }]),
        listTracked: jest.fn().mockResolvedValue([]),
      } as unknown as KeywordsService,
      {
        audit: jest.fn().mockResolvedValue({ fields: [], coverage: [] }),
      } as unknown as MetadataService,
      turns,
    );

    await expect(
      service.generate('app-1', { localization: 'en-US' }, 'usr_1'),
    ).rejects.toThrow('stop');
    expect(JSON.stringify(spend.mock.calls[0])).toContain(
      "Storefronts among this app's markets that read it: DE.",
    );
  });

  it('drafts through the gateway on behalf of the requesting user', async () => {
    const spend = jest.fn().mockRejectedValue(new Error('stop'));

    await expect(
      appStoreService(spend).generate('app-1', {}, 'usr_1'),
    ).rejects.toThrow('stop');
    expect(spend).toHaveBeenCalledTimes(1);
    const [[call, request]] = spend.mock.calls as Array<
      [unknown, AiStructuredRequest]
    >;
    expect(call).toEqual({
      feature: 'metadataDrafts',
      appId: 'app-1',
      userId: 'usr_1',
    });
    expect(request.system).toBe(SYSTEM_PROMPT);
    expect(request.content.map((part) => part.type)).toEqual(['text']);
    expect(request.schema.name).toEqual(expect.any(String));
    expect(request.background).toBeUndefined();
  });

  it('keeps its turn until every read ends, although one failed', async () => {
    const steps: string[] = [];
    during.mockImplementationOnce((_appId, load) =>
      load().finally(() => steps.push('turn ended')),
    );
    const audit = jest.fn(async () => {
      await new Promise((resolve) => setImmediate(resolve));
      steps.push('audit read');
      return { fields: [], coverage: [] };
    });
    const service = appStoreService(jest.fn(), audit);
    jest
      .spyOn(service['keywords'], 'listTracked')
      .mockRejectedValueOnce(new Error('database gone'));

    await expect(service.generate('app-1', {}, 'usr_1')).rejects.toThrow(
      'database gone',
    );

    expect(steps).toEqual(['audit read', 'turn ended']);
  });

  it('gives its turn back before the model answers', async () => {
    const steps: string[] = [];
    during.mockImplementationOnce(async (appId, load) => {
      const loaded = await load();
      steps.push(`read ${appId}`);
      return loaded;
    });
    const spend = jest.fn(() => {
      steps.push('asked the model');
      return Promise.reject(new Error('stop'));
    });

    await expect(
      appStoreService(spend).generate('app-1', {}, 'usr_1'),
    ).rejects.toThrow('stop');

    expect(steps).toEqual(['read app-1', 'asked the model']);
  });

  it('drafts from the coverage of the home listing only', async () => {
    const spend = jest.fn().mockRejectedValue(new Error('stop'));
    const audit = jest.fn().mockResolvedValue({ fields: [], coverage: [] });

    await expect(
      appStoreService(spend, audit).generate('app-1', {}, 'usr_1'),
    ).rejects.toThrow('stop');
    expect(audit).toHaveBeenCalledWith('app-1', 'us');
  });

  it('leaves competitor brands out of the keywords it drafts from', async () => {
    const spend = jest.fn().mockRejectedValue(new Error('stop'));
    const tracked = (
      text: string,
      keywordClass: TrackedKeywordItem['keywordClass'],
    ) =>
      ({
        keywordId: text,
        text,
        active: true,
        volume: 40,
        difficulty: 20,
        keywordClass,
      }) as TrackedKeywordItem;

    await expect(
      appStoreService(spend, undefined, [
        tracked('geoguessr', 'competitorBrand'),
        { ...tracked('worldle', 'generic'), possibleBrand: true },
        tracked('quiz gratuit', 'generic'),
        tracked('geo quiz', 'generic'),
      ]).generate('app-1', {}, 'usr_1'),
    ).rejects.toThrow('stop');
    const prompt = JSON.stringify(spend.mock.calls[0]);
    expect(prompt).toContain('geo quiz');
    expect(prompt).not.toContain('geoguessr');
    expect(prompt).not.toContain('worldle');
    expect(prompt).not.toContain('quiz gratuit');
  });

  it('leaves promises the listing does not back out of the keywords it drafts from', async () => {
    const spend = jest.fn().mockRejectedValue(new Error('stop'));
    const tracked = (text: string) =>
      ({
        keywordId: text,
        text,
        active: true,
        volume: 40,
        difficulty: 20,
        keywordClass: 'generic',
      }) as TrackedKeywordItem;
    const promptAt = async (price: number) => {
      spend.mockClear();
      await expect(
        appStoreService(
          spend,
          undefined,
          [
            tracked('free quiz'),
            tracked('quiz no ads'),
            tracked('trivia offline'),
          ],
          [],
          'APP_STORE',
          price,
        ).generate('app-1', {}, 'usr_1'),
      ).rejects.toThrow('stop');
      return JSON.stringify(spend.mock.calls[0]);
    };

    const paid = await promptAt(4.99);
    expect(paid).toContain('trivia offline');
    expect(paid).not.toContain('quiz no ads');
    expect(paid).not.toContain('free quiz');
    expect(await promptAt(0)).toContain('free quiz');
  });

  it('flags a tracked competitor brand that a draft puts in the listing', async () => {
    const spend = jest.fn().mockResolvedValue(
      aiCompletion({
        drafts: [
          { field: 'title', value: 'Geo Quiz World', rationale: '' },
          { field: 'subtitle', value: 'Map trivia', rationale: '' },
          { field: 'keywordField', value: 'geoguessr,atlas', rationale: '' },
        ],
      }),
    );
    const tracked = [
      {
        keywordId: 'geoguessr',
        text: 'geoguessr',
        active: true,
        keywordClass: 'competitorBrand',
      },
      {
        keywordId: 'geo quiz',
        text: 'geo quiz',
        active: true,
        keywordClass: 'generic',
      },
    ] as TrackedKeywordItem[];

    const result = await appStoreService(spend, undefined, tracked, [
      { name: 'GeoGuessr', snapshots: [{ title: 'GeoGuessr' }] },
    ]).generate('app-1', {}, 'usr_1');

    expect(
      result.drafts
        .find((draft) => draft.field === 'keywordField')
        ?.issues.map((issue) => issue.rule),
    ).toContain('contains-competitor-brand');
  });

  it('reads a google play title its developer spells as the name of the app', async () => {
    const spend = jest.fn().mockResolvedValue(
      aiCompletion({
        drafts: [{ field: 'title', value: 'Free Fire', rationale: '' }],
      }),
    );

    const result = await appStoreService(
      spend,
      undefined,
      [],
      [],
      'GOOGLE_PLAY',
    ).generate('app-1', { fields: ['title'] }, 'usr_1');

    expect(
      result.drafts
        .find((draft) => draft.field === 'title')
        ?.issues.map((issue) => issue.rule),
    ).not.toContain('policy-term');
  });

  it('flags a claim to be first in an App Store draft, but not the name of the app', async () => {
    const spend = jest.fn().mockResolvedValue(
      aiCompletion({
        drafts: [
          { field: 'title', value: 'Best Fiends: Puzzle', rationale: '' },
          { field: 'subtitle', value: 'The best match game', rationale: '' },
          { field: 'keywordField', value: 'best,match,puzzle', rationale: '' },
        ],
      }),
    );
    const flaggedFor = async (name: string) => {
      const service = appStoreService(spend);
      jest.spyOn(service['prisma'].app, 'findFirst').mockResolvedValue({
        id: 'app-1',
        store: 'APP_STORE',
        country: 'us',
        name,
        storeAppId: '868013618',
      } as never);
      const { drafts } = await service.generate('app-1', {}, 'usr_1');
      return drafts.flatMap(({ field, issues }) =>
        issues.some(({ rule }) => rule === 'policy-term') ? [field] : [],
      );
    };

    expect(await flaggedFor('Match Puzzle')).toEqual(['title', 'subtitle']);
    expect(await flaggedFor('Best Fiends - Match 3 Games')).toEqual([
      'subtitle',
    ]);
    expect(await flaggedFor('Best Fiends Match 3 Games')).toEqual(['subtitle']);
    expect(await flaggedFor('Match Puzzle: Best Games')).toEqual([
      'title',
      'subtitle',
    ]);
  });
});
