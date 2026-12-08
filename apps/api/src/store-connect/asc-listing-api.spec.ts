import { AscListingApi } from './asc-listing-api';
import { AscError } from './asc-errors';
import type { AscRequest, AscResponse, AscTransport } from './asc-transport';
import {
  failure,
  ok,
  recordedRequester,
  requesterOn,
} from './asc-transport.fixture';

const NOMINATION_STATE_VALUES = ['DRAFT', 'SUBMITTED', 'ARCHIVED'];

interface VersionEntry {
  state: string;
  version: string;
  createdDate: string;
}

const versions = (entries: VersionEntry[]): AscResponse =>
  ok({
    data: entries.map((entry, index) => ({
      id: String(900 - index),
      type: 'appStoreVersions',
      attributes: {
        appStoreState: entry.state,
        versionString: entry.version,
        createdDate: entry.createdDate,
      },
    })),
    links: {},
  });

const localizations = (locales: string[]): AscResponse =>
  ok({
    data: locales.map((locale) => ({
      id: `loc-${locale}`,
      type: 'appStoreVersionLocalizations',
      attributes: { locale, keywords: locale === 'empty' ? '' : 'focus,timer' },
    })),
    links: {},
  });

function recorded(...responses: AscResponse[]) {
  const { requester, requests } = recordedRequester(...responses);
  return { api: new AscListingApi(requester), requests };
}

describe('AscListingApi.liveVersion', () => {
  it('reads the live ios version for the app', async () => {
    const { api, requests } = recorded(
      versions([
        {
          state: 'READY_FOR_SALE',
          version: '2.0',
          createdDate: '2026-01-15T10:00:00.000Z',
        },
      ]),
    );

    await expect(api.liveVersion('1476097583')).resolves.toEqual({
      id: '900',
      version: '2.0',
    });
    expect(requests[0]).toMatchObject({
      method: 'GET',
      path: '/v1/apps/1476097583/appStoreVersions?filter[appStoreState]=READY_FOR_SALE&filter[platform]=IOS&fields[appStoreVersions]=versionString,createdDate&limit=200',
    });
  });

  it('takes the newest live version when Apple answers several', async () => {
    const { api } = recorded(
      versions([
        {
          state: 'READY_FOR_SALE',
          version: '1.9',
          createdDate: '2025-06-01T10:00:00.000Z',
        },
        {
          state: 'READY_FOR_SALE',
          version: '2.0',
          createdDate: '2026-01-15T10:00:00.000Z',
        },
      ]),
    );

    await expect(api.liveVersion('1476097583')).resolves.toEqual({
      id: '899',
      version: '2.0',
    });
  });

  it('answers null when no version is live', async () => {
    const { api } = recorded(failure(404, 'NOT_FOUND'));

    await expect(api.liveVersion('1476097583')).rejects.toThrow(AscError);
  });
});

describe('AscListingApi on an answer it cannot read', () => {
  it('refuses unreadable versions instead of reading no live version', async () => {
    const { api } = recorded(ok(null));

    await expect(api.liveVersion('1476097583')).rejects.toThrow(AscError);
  });

  it('refuses unreadable localizations instead of reading none served', async () => {
    const { api } = recorded(ok(null));

    await expect(api.versionLocalizations('900')).rejects.toThrow(AscError);
  });
});

describe('AscListingApi.versionLocalizations', () => {
  it('reads locale, keywords and promotional text per localization', async () => {
    const { api, requests } = recorded(
      ok({
        data: [
          {
            id: 'loc-1',
            type: 'appStoreVersionLocalizations',
            attributes: {
              locale: 'en-US',
              keywords: 'focus,timer',
              promotionalText: 'Two weeks of focus.',
              description: 'Focus in short sessions.',
            },
          },
          {
            id: 'loc-2',
            type: 'appStoreVersionLocalizations',
            attributes: { locale: 'de-DE', keywords: 'fokus' },
          },
        ],
        links: {},
      }),
    );

    await expect(api.versionLocalizations('900')).resolves.toEqual([
      {
        locale: 'en-US',
        keywords: 'focus,timer',
        promotionalText: 'Two weeks of focus.',
        description: 'Focus in short sessions.',
      },
      {
        locale: 'de-DE',
        keywords: 'fokus',
        promotionalText: null,
        description: null,
      },
    ]);
    expect(requests[0].path).toBe(
      '/v1/appStoreVersions/900/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,keywords,promotionalText,description&limit=200',
    );
  });

  it('reads an empty keyword field as an empty string', async () => {
    const { api } = recorded(localizations(['empty']));

    await expect(api.versionLocalizations('900')).resolves.toEqual([
      {
        locale: 'empty',
        keywords: '',
        promotionalText: null,
        description: null,
      },
    ]);
  });
});

describe('AscListingApi.primaryLocale', () => {
  it('reads the primary locale of the app', async () => {
    const { api, requests } = recorded(
      ok({
        data: {
          id: '1476097583',
          type: 'apps',
          attributes: { primaryLocale: 'en-US' },
        },
      }),
    );

    await expect(api.primaryLocale('1476097583')).resolves.toBe('en-US');
    expect(requests[0].path).toBe(
      '/v1/apps/1476097583?fields[apps]=primaryLocale',
    );
  });

  it('answers null when the app carries no primary locale', async () => {
    const { api } = recorded(
      ok({ data: { id: '1476097583', type: 'apps', attributes: {} } }),
    );

    await expect(api.primaryLocale('1476097583')).resolves.toBeNull();
  });
});

describe('AscListingApi.nominations', () => {
  it('reads each state in its own request, because apple refuses a list of states', async () => {
    const requests: AscRequest[] = [];
    const appleNominations: AscTransport = (request) => {
      requests.push(request);
      const state = new URLSearchParams(request.path.split('?')[1]).get(
        'filter[state]',
      );
      if (!state || !NOMINATION_STATE_VALUES.includes(state)) {
        return Promise.resolve(
          ok(
            {
              errors: [
                {
                  status: '400',
                  code: 'PARAMETER_ERROR.INVALID',
                  detail: 'Expect one of DRAFT,SUBMITTED,ARCHIVED',
                },
              ],
            },
            400,
          ),
        );
      }
      return Promise.resolve(
        ok({
          data: [
            {
              id: `nom-${state}`,
              type: 'nominations',
              attributes: {
                state,
                submittedDate:
                  state === 'SUBMITTED' ? '2026-10-01T09:30:00.000Z' : null,
                publishStartDate: '2026-11-15T00:00:00.000Z',
                publishEndDate: '2026-12-15T00:00:00.000Z',
              },
            },
          ],
          links: {},
        }),
      );
    };
    const api = new AscListingApi(requesterOn(appleNominations));

    await expect(
      api.nominations('1476097583', ['DRAFT', 'SUBMITTED']),
    ).resolves.toEqual([
      {
        id: 'nom-DRAFT',
        state: 'DRAFT',
        submittedDate: null,
        publishStartDate: '2026-11-15T00:00:00.000Z',
        publishEndDate: '2026-12-15T00:00:00.000Z',
      },
      {
        id: 'nom-SUBMITTED',
        state: 'SUBMITTED',
        submittedDate: '2026-10-01T09:30:00.000Z',
        publishStartDate: '2026-11-15T00:00:00.000Z',
        publishEndDate: '2026-12-15T00:00:00.000Z',
      },
    ]);
    expect(requests.map(({ path }) => path)).toEqual([
      '/v1/nominations?filter[state]=DRAFT&filter[relatedApps]=1476097583&fields[nominations]=state,submittedDate,publishStartDate,publishEndDate&limit=200',
      '/v1/nominations?filter[state]=SUBMITTED&filter[relatedApps]=1476097583&fields[nominations]=state,submittedDate,publishStartDate,publishEndDate&limit=200',
    ]);
  });

  it('reads one state in one request', async () => {
    const { api, requests } = recorded(ok({ data: [], links: {} }));

    await api.nominations('1476097583', ['DRAFT']);

    expect(requests.map(({ path }) => path)).toEqual([
      '/v1/nominations?filter[state]=DRAFT&filter[relatedApps]=1476097583&fields[nominations]=state,submittedDate,publishStartDate,publishEndDate&limit=200',
    ]);
  });
});
