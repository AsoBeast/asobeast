import { AscError, AscForbiddenError } from './asc-errors';
import { AscReviewsApi } from './asc-reviews-api';
import {
  ascFixture,
  failure,
  ok,
  recordedRequester,
} from './asc-transport.fixture';
import type { AscResponse } from './asc-transport';

const page1 = ascFixture('customer-reviews-page-1');
const page2 = ascFixture('customer-reviews-page-2');
const answered1 = ascFixture('answered-reviews-page-1');
const answered2 = ascFixture('answered-reviews-page-2');
const response = ascFixture('customer-review-response');

const FIRST_PAGE =
  '/v1/apps/123/customerReviews?filter[territory]=USA&sort=-createdDate&limit=200&fields[customerReviews]=rating,title,body,reviewerNickname,createdDate,territory';

const refusal = (
  status: number,
  code: string,
  detail: string,
): AscResponse => ({
  status,
  body: { errors: [{ status: String(status), code, detail }] },
  retryAfter: null,
});

function recordedWithPause(...responses: AscResponse[]) {
  const { requester, requests, pause } = recordedRequester(...responses);
  return { api: new AscReviewsApi(requester), requests, pause };
}

const recorded = (...responses: AscResponse[]) => {
  const { api, requests } = recordedWithPause(...responses);
  return { api, requests };
};

describe('AscReviewsApi.seesApp', () => {
  it.each([
    ['lists the app', [{ type: 'apps', id: '123' }], true],
    ['lists no app', [], false],
    ['lists another app', [{ type: 'apps', id: '1234' }], false],
  ])('reads the visible apps when the key %s', async (_, data, sees) => {
    const { api, requests } = recorded(ok({ data, links: {} }));

    await expect(api.seesApp('123')).resolves.toBe(sees);
    expect(requests.map(({ method, path }) => [method, path])).toEqual([
      ['GET', '/v1/apps?filter[id]=123&fields[apps]=name'],
    ]);
  });
});

describe('AscReviewsApi.customerReviews', () => {
  it('lists the customer reviews of a territory newest first and stops at the date given', async () => {
    const { api, requests } = recorded(ok(page1), ok(page2), ok(page1));

    const reviews = await api.customerReviews('123', {
      territory: 'USA',
      until: '2026-09-01T00:00:00Z',
      maxPages: 5,
    });

    expect(requests.map((request) => request.path)).toEqual([
      FIRST_PAGE,
      '/v1/apps/123/customerReviews?filter%5Bterritory%5D=USA&sort=-createdDate&cursor=Mw.AK1&limit=200',
    ]);
    expect(reviews.map((review) => review.id)).toEqual([
      '00000028-b08c-0014-729e-fbd500000001',
      '00000028-b08c-0014-729e-fbd500000002',
      '00000028-b08c-0014-729e-fbd500000003',
      '00000028-b08c-0014-729e-fbd500000004',
      '00000028-b08c-0014-729e-fbd500000005',
    ]);
    expect(reviews[0]).toEqual({
      id: '00000028-b08c-0014-729e-fbd500000001',
      rating: 1,
      title: 'Crashes on launch',
      body: 'Every time I open it the app closes.',
      reviewerNickname: 'sleepless',
      createdDate: '2026-09-05T08:12:00-07:00',
      territory: 'USA',
    });
    expect(reviews[1].title).toBeNull();
  });

  it('keeps reading while the last review sits exactly at the date given', async () => {
    const { api, requests } = recorded(ok(page1), ok(page2));

    await api.customerReviews('123', {
      territory: 'USA',
      until: '2026-09-03T09:00:00-07:00',
      maxPages: 5,
    });

    expect(requests).toHaveLength(2);
  });

  it('lists without a territory filter when none is given', async () => {
    const { api, requests } = recorded(ok({ data: [] }));

    await expect(
      api.customerReviews('123', { territory: null, until: null, maxPages: 1 }),
    ).resolves.toEqual([]);
    expect(requests[0].path).toBe(
      '/v1/apps/123/customerReviews?sort=-createdDate&limit=200&fields[customerReviews]=rating,title,body,reviewerNickname,createdDate,territory',
    );
  });

  it('narrows the list to one rating when given', async () => {
    const { api, requests } = recorded(ok({ data: [] }));

    await api.customerReviews('123', {
      territory: 'USA',
      rating: 1,
      until: null,
      maxPages: 1,
    });

    expect(requests[0].path).toBe(
      '/v1/apps/123/customerReviews?filter[territory]=USA&filter[rating]=1&sort=-createdDate&limit=200&fields[customerReviews]=rating,title,body,reviewerNickname,createdDate,territory',
    );
  });

  it('caps the pages it reads even before the date given', async () => {
    const { api, requests } = recorded(ok(page1), ok(page2));

    await api.customerReviews('123', {
      territory: 'USA',
      until: '2020-01-01T00:00:00Z',
      maxPages: 1,
    });

    expect(requests).toHaveLength(1);
  });

  it('caps the pages it reads', async () => {
    const { api, requests } = recorded(ok(page1), ok(page2), ok(page1));

    await api.customerReviews('123', {
      territory: 'USA',
      until: null,
      maxPages: 2,
    });

    expect(requests).toHaveLength(2);
  });

  it('reads a 403 on the review list as a missing role', async () => {
    const { api } = recorded(
      refusal(403, 'FORBIDDEN_ERROR', 'This request is forbidden.'),
    );

    await expect(
      api.customerReviews('123', {
        territory: 'USA',
        until: null,
        maxPages: 1,
      }),
    ).rejects.toBeInstanceOf(AscForbiddenError);
  });
});

describe('AscReviewsApi.answeredReviews', () => {
  const answeredIn = (
    bodies: unknown[],
    query: { territory?: string | null; maxPages?: number } = {},
  ) => {
    const { api, requests } = recorded(...bodies.map((body) => ok(body)));
    return {
      requests,
      list: api.answeredReviews('123', {
        territory: 'USA',
        maxPages: 10,
        ...query,
      }),
    };
  };

  it('asks for answered reviews of one territory with their responses', async () => {
    const { list, requests } = answeredIn([answered1, answered2]);
    await list;

    expect(requests.map(({ path }) => path)).toEqual([
      '/v1/apps/123/customerReviews?exists[publishedResponse]=true&include=response&filter[territory]=USA&sort=-createdDate&limit=200&fields[customerReviews]=rating,title,body,reviewerNickname,createdDate,territory,response&fields[customerReviewResponses]=responseBody,lastModifiedDate,state',
      '/v1/apps/123/customerReviews?exists%5BpublishedResponse%5D=true&include=response&cursor=Mw.AK1&limit=200',
    ]);
  });

  it('asks without a territory filter when none is given', async () => {
    const { list, requests } = answeredIn([{ data: [] }], { territory: null });
    await list;

    expect(requests[0].path).toContain('&include=response&sort=-createdDate&');
  });

  it('pairs a review with its own response, whatever the order of the list', async () => {
    const { reviews } = await answeredIn([answered1, answered2]).list;

    expect(reviews[0]).toEqual({
      id: '00000031-c19d-0025-83af-0ce600000001',
      rating: 1,
      title: 'Timer stops',
      body: 'The timer stops when the screen locks.',
      reviewerNickname: 'earlybird',
      createdDate: '2026-09-05T08:12:00-07:00',
      territory: 'USA',
      reply: {
        responseId: 'a1b2c3d4-0000-4000-8000-000000000001',
        text: 'Fixed in 3.5, please update.',
        repliedAt: new Date('2026-09-06T15:30:00.000Z'),
        state: 'PUBLISHED',
      },
    });
    expect(reviews[1].reply).toEqual({
      responseId: 'a1b2c3d4-0000-4000-8000-000000000002',
      text: 'Glad you like them.',
      repliedAt: new Date('2026-09-06T16:45:00.000Z'),
      state: 'PENDING_PUBLISH',
    });
    expect(reviews[3].reply?.text).toBe('Thank you, that means a lot.');
  });

  it.each([
    ['is missing from the answer', []],
    ['has no text', [{ lastModifiedDate: '2026-09-06T08:30:00-07:00' }]],
    [
      'has an empty text',
      [{ responseBody: ' ', lastModifiedDate: '2026-09-06T08:30:00-07:00' }],
    ],
    ['has no date', [{ responseBody: 'Fixed' }]],
    [
      'has an unreadable date',
      [{ responseBody: 'Fixed', lastModifiedDate: 'soon' }],
    ],
  ])(
    'keeps a review whose response %s, without a reply',
    async (_, responses) => {
      const { reviews } = await answeredIn([
        {
          data: [
            {
              id: 'asc-1',
              relationships: {
                response: {
                  data: { type: 'customerReviewResponses', id: 'resp-1' },
                },
              },
            },
          ],
          included: responses.map((attributes) => ({
            type: 'customerReviewResponses',
            id: 'resp-1',
            attributes,
          })),
        },
      ]).list;

      expect(reviews).toEqual([
        expect.objectContaining({ id: 'asc-1', reply: null }),
      ]);
    },
  );

  it.each([
    [1, false, 1],
    [2, true, 2],
    [10, true, 2],
  ])(
    'with a cap of %i pages says the list is complete: %s',
    async (maxPages, complete, requested) => {
      const { list, requests } = answeredIn([answered1, answered2], {
        maxPages,
      });

      expect((await list).complete).toBe(complete);
      expect(requests).toHaveLength(requested);
    },
  );

  it('reads an empty list as complete', async () => {
    await expect(answeredIn([{ data: [] }]).list).resolves.toEqual({
      reviews: [],
      complete: true,
    });
  });
});

describe('AscReviewsApi.hasResponse', () => {
  const link = { type: 'customerReviewResponses', id: 'resp-1' };

  it.each([
    [
      'a linked response',
      { data: { id: 'asc-1', relationships: { response: { data: link } } } },
      true,
    ],
    [
      'an included response without a link',
      { data: { id: 'asc-1' }, included: [link] },
      true,
    ],
    [
      'an empty link',
      { data: { id: 'asc-1', relationships: { response: { data: null } } } },
      false,
    ],
    [
      'a relation without data',
      { data: { id: 'asc-1', relationships: { response: {} } } },
      false,
    ],
    [
      'nothing but another included resource',
      { data: { id: 'asc-1' }, included: [{ type: 'apps', id: '1' }] },
      false,
    ],
  ])('reads %s', async (_, body, expected) => {
    const { api, requests } = recorded(ok(body));

    await expect(api.hasResponse('asc-1')).resolves.toBe(expected);
    expect(requests[0]).toMatchObject({
      method: 'GET',
      path: '/v1/customerReviews/asc-1?include=response',
    });
  });

  it('throws for a review apple no longer has', async () => {
    const { api } = recorded(failure(404, 'NOT_FOUND'));

    await expect(api.hasResponse('asc-1')).rejects.toMatchObject({
      status: 404,
    });
  });

  it('refuses an answer that names no review', async () => {
    const { api } = recorded(ok({ data: null }));

    await expect(api.hasResponse('asc-1')).rejects.toMatchObject({
      status: 502,
    });
  });
});

describe('AscReviewsApi.currentReview', () => {
  const link = { type: 'customerReviewResponses', id: 'resp-1' };
  const REVIEW = { id: 'asc/1', attributes: { rating: 2, body: 'Slow' } };
  const linked = { ...REVIEW, relationships: { response: { data: link } } };
  const served = (state: string) => ({
    ...link,
    attributes: {
      responseBody: 'Thank you',
      lastModifiedDate: '2026-10-21T09:00:00Z',
      state,
    },
  });

  it.each([
    ['a review with its published response', 'PUBLISHED'],
    ['a response that waits to be published', 'PENDING_PUBLISH'],
  ])('reads %s', async (_, state) => {
    const { api, requests } = recorded(
      ok({ data: linked, included: [served(state)] }),
    );

    await expect(api.currentReview('asc/1')).resolves.toMatchObject({
      id: 'asc/1',
      rating: 2,
      reply: {
        responseId: 'resp-1',
        text: 'Thank you',
        repliedAt: new Date('2026-10-21T09:00:00Z'),
        state,
      },
    });
    expect(requests[0]).toMatchObject({
      method: 'GET',
      path: '/v1/customerReviews/asc%2F1?include=response',
    });
  });

  it('reads an included response the review does not link', async () => {
    const { api } = recorded(
      ok({ data: REVIEW, included: [served('PUBLISHED')] }),
    );

    await expect(api.currentReview('asc/1')).resolves.toMatchObject({
      reply: { responseId: 'resp-1' },
    });
  });

  it('answers no reply without a link and without an included response', async () => {
    const { api } = recorded(ok({ data: REVIEW }));

    await expect(api.currentReview('asc/1')).resolves.toMatchObject({
      rating: 2,
      reply: null,
    });
  });

  it.each([
    ['a linked response that is not included', { data: linked }],
    [
      'an included response without a body',
      { data: linked, included: [{ ...link, attributes: {} }] },
    ],
  ])('refuses %s', async (_, body) => {
    const { api } = recorded(ok(body));

    await expect(api.currentReview('asc/1')).rejects.toMatchObject({
      name: 'AscError',
      status: 502,
    });
  });

  it('keeps the 404 of a review that is gone', async () => {
    const { api } = recorded(failure(404, 'NOT_FOUND'));

    await expect(api.currentReview('asc/1')).rejects.toMatchObject({
      status: 404,
    });
  });
});

describe('AscReviewsApi.respond', () => {
  it('responds to a review', async () => {
    const { api, requests } = recorded(ok(response, 201));

    await expect(
      api.respond('00000028-b08c-0014-729e-fbd500000001', 'Thank you'),
    ).resolves.toEqual({
      id: 'f4a1c2d3-5e6f-4a7b-8c9d-0e1f2a3b4c5d',
      state: 'PENDING_PUBLISH',
      lastModifiedDate: '2026-10-21T09:00:00-07:00',
    });
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: '/v1/customerReviewResponses',
      body: {
        data: {
          type: 'customerReviewResponses',
          attributes: { responseBody: 'Thank you' },
          relationships: {
            review: {
              data: {
                type: 'customerReviews',
                id: '00000028-b08c-0014-729e-fbd500000001',
              },
            },
          },
        },
      },
    });
  });

  it('sends a response once even when apple answers a server error', async () => {
    const { api, requests, pause } = recordedWithPause(
      failure(503, 'UNAVAILABLE'),
      ok(response, 201),
    );

    await expect(api.respond('r', 'Thank you')).rejects.toMatchObject({
      status: 503,
    });
    expect(requests).toHaveLength(1);
    expect(pause).not.toHaveBeenCalled();
  });

  it('reads a 403 on a response as a missing role', async () => {
    const { api } = recorded(failure(403, 'FORBIDDEN_ERROR'));

    await expect(api.respond('r', 'Thank you')).rejects.toBeInstanceOf(
      AscForbiddenError,
    );
  });

  it.each([409, 422])(
    "reads a %i on a response as the store's refusal with apple's detail",
    async (status) => {
      const { api } = recorded(
        refusal(status, 'ENTITY_ERROR', 'The response body is invalid.'),
      );

      const error: unknown = await api
        .respond('r', 'Thank you')
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(AscError);
      expect(error).not.toBeInstanceOf(AscForbiddenError);
      expect(error).toMatchObject({
        status,
        message: 'The response body is invalid.',
      });
    },
  );

  it('refuses an answer that names no response', async () => {
    const { api } = recorded(ok({}, 201));

    await expect(api.respond('r', 'Thank you')).rejects.toMatchObject({
      status: 502,
    });
  });
});

describe('AscReviewsApi.deleteResponse', () => {
  it('treats a response apple no longer has as deleted', async () => {
    const { api } = recorded(failure(404, 'NOT_FOUND'));

    await expect(api.deleteResponse('resp-1')).resolves.toBeUndefined();
  });

  it('deletes once even when apple answers a server error', async () => {
    const { api, requests } = recorded(
      failure(503, 'UNAVAILABLE'),
      ok(null, 204),
    );

    await expect(api.deleteResponse('resp-1')).rejects.toMatchObject({
      status: 503,
    });
    expect(requests).toHaveLength(1);
  });

  it('keeps a refused delete as a missing role', async () => {
    const { api } = recorded(failure(403, 'FORBIDDEN_ERROR'));

    await expect(api.deleteResponse('resp-1')).rejects.toBeInstanceOf(
      AscForbiddenError,
    );
  });

  it('deletes a response', async () => {
    const { api, requests } = recorded(ok(null, 204));

    await expect(api.deleteResponse('resp-1')).resolves.toBeUndefined();
    expect(requests[0]).toMatchObject({
      method: 'DELETE',
      path: '/v1/customerReviewResponses/resp-1',
    });
  });
});
