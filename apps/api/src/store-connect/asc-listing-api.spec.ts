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

const EVENTS_PATH =
  '/v1/apps/1476097583/appEvents?fields[appEvents]=eventState,territorySchedules,archivedTerritorySchedules&limit=200';

const eventsPage = (
  entries: { id: string; attributes?: Record<string, unknown> }[],
  next?: string,
): AscResponse =>
  ok({
    data: entries.map((entry) => ({ type: 'appEvents', ...entry })),
    links: next === undefined ? {} : { next },
  });

describe('AscListingApi.appEvents', () => {
  it('reads the states and schedules of every event of the app', async () => {
    const { api, requests } = recorded(
      eventsPage([
        {
          id: 'event-1',
          attributes: {
            eventState: 'PUBLISHED',
            territorySchedules: [
              {
                territories: ['USA', 'GBR'],
                publishStart: '2026-11-28T00:00:00Z',
                eventStart: '2026-12-01T00:00:00Z',
                eventEnd: '2026-12-20T00:00:00Z',
              },
            ],
          },
        },
        {
          id: 'event-2',
          attributes: {
            eventState: 'PAST',
            archivedTerritorySchedules: [
              {
                territories: ['USA'],
                publishStart: '2026-09-28T00:00:00Z',
                eventStart: '2026-10-01T00:00:00Z',
                eventEnd: '2026-10-31T00:00:00Z',
              },
            ],
          },
        },
      ]),
    );

    await expect(api.appEvents('1476097583')).resolves.toEqual([
      {
        id: 'event-1',
        state: 'PUBLISHED',
        schedules: [
          {
            territories: ['USA', 'GBR'],
            eventStart: '2026-12-01T00:00:00Z',
            eventEnd: '2026-12-20T00:00:00Z',
          },
        ],
        archivedSchedules: [],
      },
      {
        id: 'event-2',
        state: 'PAST',
        schedules: [],
        archivedSchedules: [
          {
            territories: ['USA'],
            eventStart: '2026-10-01T00:00:00Z',
            eventEnd: '2026-10-31T00:00:00Z',
          },
        ],
      },
    ]);
    expect(requests[0].path).toBe(EVENTS_PATH);
  });

  it('follows the next page', async () => {
    const { api, requests } = recorded(
      eventsPage(
        [{ id: 'event-1', attributes: { eventState: 'DRAFT' } }],
        `https://api.appstoreconnect.apple.com${EVENTS_PATH}&cursor=abc`,
      ),
      eventsPage([{ id: 'event-2', attributes: { eventState: 'APPROVED' } }]),
    );

    const events = await api.appEvents('1476097583');

    expect(events.map(({ id }) => id)).toEqual(['event-1', 'event-2']);
    expect(requests).toHaveLength(2);
  });

  it('answers empty schedules for an event that has none', async () => {
    const { api } = recorded(eventsPage([{ id: 'event-1' }]));

    await expect(api.appEvents('1476097583')).resolves.toEqual([
      { id: 'event-1', state: '', schedules: [], archivedSchedules: [] },
    ]);
  });

  it('keeps only string territories and dates', async () => {
    const { api } = recorded(
      eventsPage([
        {
          id: 'event-1',
          attributes: {
            eventState: 'APPROVED',
            territorySchedules: [
              {
                territories: 'USA',
                eventStart: '2026-12-01T00:00:00Z',
                eventEnd: 12,
              },
            ],
          },
        },
      ]),
    );

    const [event] = await api.appEvents('1476097583');

    expect(event.schedules).toEqual([
      { territories: [], eventStart: '2026-12-01T00:00:00Z', eventEnd: null },
    ]);
  });
});
