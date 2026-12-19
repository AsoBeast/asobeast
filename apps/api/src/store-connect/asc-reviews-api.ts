import { AscError } from './asc-errors';
import {
  createdResource,
  includedResource,
  unreadable,
  type AscRequester,
  type Resource,
} from './asc-requester';

export const ASC_REVIEW_FIELDS =
  'rating,title,body,reviewerNickname,createdDate,territory';
const REVIEW_PAGE_SIZE = 200;
const MISSING = 404;
const RESPONSE_TYPE = 'customerReviewResponses';
const RESPONSE_RELATION = 'response';
const RESPONSE_FIELDS = 'responseBody,lastModifiedDate,state';

export interface AscCustomerReview {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  reviewerNickname: string | null;
  createdDate: string;
  territory: string;
}

export type AscResponseState = 'PENDING_PUBLISH' | 'PUBLISHED';

export interface AscReviewResponse {
  id: string;
  state: AscResponseState;
  lastModifiedDate: string;
}

export interface AscPublishedReply {
  responseId: string;
  text: string;
  repliedAt: Date;
  state: AscResponseState;
}

export interface AscAnsweredReview extends AscCustomerReview {
  reply: AscPublishedReply | null;
}

export interface AnsweredReviewList {
  reviews: AscAnsweredReview[];
  complete: boolean;
}

export interface AnsweredListQuery {
  territory: string | null;
  maxPages: number;
}

export interface ReviewListQuery {
  territory: string | null;
  rating?: number;
  until: string | null;
  maxPages: number;
}

type ReviewAttributes = Partial<Omit<AscCustomerReview, 'id'>>;
type ResponseAttributes = Partial<
  Omit<AscReviewResponse, 'id'> & { responseBody: string }
>;

const toCustomerReview = ({
  id,
  attributes,
}: Resource<ReviewAttributes>): AscCustomerReview => ({
  id,
  rating: attributes?.rating ?? 0,
  title: attributes?.title ?? null,
  body: attributes?.body ?? '',
  reviewerNickname: attributes?.reviewerNickname ?? null,
  createdDate: attributes?.createdDate ?? '',
  territory: attributes?.territory ?? '',
});

function toPublishedReply(
  response: Resource<ResponseAttributes> | null,
): AscPublishedReply | null {
  const { responseBody, lastModifiedDate, state } = response?.attributes ?? {};
  const repliedAt = new Date(lastModifiedDate ?? '');
  if (!response || !responseBody?.trim() || Number.isNaN(repliedAt.getTime())) {
    return null;
  }
  return {
    responseId: response.id,
    text: responseBody,
    repliedAt,
    state: state ?? 'PENDING_PUBLISH',
  };
}

const toAnsweredReview = (
  review: Resource<ReviewAttributes>,
  included: readonly Resource<unknown>[],
): AscAnsweredReview => ({
  ...toCustomerReview(review),
  reply: toPublishedReply(
    includedResource<ResponseAttributes>(review, RESPONSE_RELATION, included),
  ),
});

const territoryFilter = (territory: string | null): string =>
  territory === null
    ? ''
    : `filter[territory]=${encodeURIComponent(territory)}&`;

const answeredPath = (appId: string, territory: string | null): string =>
  [
    `/v1/apps/${encodeURIComponent(appId)}/customerReviews?`,
    `exists[publishedResponse]=true&include=${RESPONSE_RELATION}&`,
    territoryFilter(territory),
    `sort=-createdDate&limit=${REVIEW_PAGE_SIZE}`,
    `&fields[customerReviews]=${ASC_REVIEW_FIELDS},${RESPONSE_RELATION}`,
    `&fields[${RESPONSE_TYPE}]=${RESPONSE_FIELDS}`,
  ].join('');

const listPath = (
  appId: string,
  { territory, rating }: ReviewListQuery,
): string =>
  [
    `/v1/apps/${encodeURIComponent(appId)}/customerReviews?`,
    territoryFilter(territory),
    rating === undefined ? '' : `filter[rating]=${rating}&`,
    `sort=-createdDate&limit=${REVIEW_PAGE_SIZE}&fields[customerReviews]=${ASC_REVIEW_FIELDS}`,
  ].join('');

const olderThan = (
  review: AscCustomerReview | undefined,
  until: string | null,
): boolean =>
  until !== null &&
  review !== undefined &&
  Date.parse(review.createdDate) < Date.parse(until);

export class AscReviewsApi {
  constructor(private readonly requester: AscRequester) {}

  async seesApp(appId: string): Promise<boolean> {
    const apps = await this.requester.page(
      `/v1/apps?filter[id]=${encodeURIComponent(appId)}&fields[apps]=name`,
    );
    return apps.some(({ id }) => id === appId);
  }

  async customerReviews(
    appId: string,
    query: ReviewListQuery,
  ): Promise<AscCustomerReview[]> {
    const reviews: AscCustomerReview[] = [];
    let pages = 0;
    for await (const page of this.requester.pages<ReviewAttributes>(
      listPath(appId, query),
    )) {
      reviews.push(...page.map(toCustomerReview));
      pages += 1;
      if (pages >= query.maxPages || olderThan(reviews.at(-1), query.until)) {
        break;
      }
    }
    return reviews;
  }

  async answeredReviews(
    appId: string,
    { territory, maxPages }: AnsweredListQuery,
  ): Promise<AnsweredReviewList> {
    const reviews: AscAnsweredReview[] = [];
    let complete = false;
    let pages = 0;
    for await (const page of this.requester.listPages<ReviewAttributes>(
      answeredPath(appId, territory),
    )) {
      reviews.push(
        ...page.data.map((review) => toAnsweredReview(review, page.included)),
      );
      complete = page.last;
      pages += 1;
      if (pages >= maxPages) break;
    }
    return { reviews, complete };
  }

  async hasResponse(reviewId: string): Promise<boolean> {
    const { isAnswered } = await this.reviewWithResponse(reviewId);
    return isAnswered;
  }

  async currentReview(reviewId: string): Promise<AscAnsweredReview> {
    const { review, response, isAnswered } =
      await this.reviewWithResponse(reviewId);
    const reply = toPublishedReply(response);
    if (isAnswered && !reply) throw unreadable();
    return { ...toCustomerReview(review), reply };
  }

  private async reviewWithResponse(reviewId: string) {
    const { data, included } = await this.requester.one<ReviewAttributes>(
      `/v1/customerReviews/${encodeURIComponent(reviewId)}?include=${RESPONSE_RELATION}`,
    );
    const response = (included.find(({ type }) => type === RESPONSE_TYPE) ??
      null) as Resource<ResponseAttributes> | null;
    return {
      review: data,
      response,
      isAnswered:
        response !== null ||
        Boolean(data.relationships?.[RESPONSE_RELATION]?.data),
    };
  }

  async respond(reviewId: string, text: string): Promise<AscReviewResponse> {
    const response = await this.requester.send(
      {
        method: 'POST',
        path: `/v1/${RESPONSE_TYPE}`,
        body: {
          data: {
            type: RESPONSE_TYPE,
            attributes: { responseBody: text },
            relationships: {
              review: { data: { type: 'customerReviews', id: reviewId } },
            },
          },
        },
      },
      false,
    );
    const created = createdResource<ResponseAttributes>(response);
    return {
      id: created.id,
      state: created.attributes?.state ?? 'PENDING_PUBLISH',
      lastModifiedDate: created.attributes?.lastModifiedDate ?? '',
    };
  }

  async deleteResponse(responseId: string): Promise<void> {
    try {
      await this.requester.send(
        {
          method: 'DELETE',
          path: `/v1/${RESPONSE_TYPE}/${encodeURIComponent(responseId)}`,
        },
        false,
      );
    } catch (error) {
      if (!(error instanceof AscError && error.status === MISSING)) throw error;
    }
  }
}
