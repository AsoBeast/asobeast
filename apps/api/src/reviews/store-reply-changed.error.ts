import {
  type ReviewItem,
  type Store,
  STORE_REPLY_CHANGED,
  type StoreReplyChangedDetail,
} from '@asobeast/shared';

const CHANGED: Record<Store, string> = {
  APP_STORE:
    'App Store Connect holds another reply to this review, so nothing was posted. Read it, then post again to replace it.',
  GOOGLE_PLAY:
    'Google Play shows another reply to this review, so nothing was posted. Read it, then post again to replace it.',
};

const REMOVED: Record<Store, string> = {
  APP_STORE:
    'The reply to this review was removed in App Store Connect, so nothing was posted. Post again to answer it anyway.',
  GOOGLE_PLAY:
    'The reply to this review was removed on Google Play, so nothing was posted. Post again to answer it anyway.',
};

export class StoreReplyChangedError extends Error {
  readonly detail: StoreReplyChangedDetail;

  constructor(store: Store, review: ReviewItem) {
    const text = review.replyText ?? null;
    super((text === null ? REMOVED : CHANGED)[store]);
    this.name = 'StoreReplyChangedError';
    this.detail = { code: STORE_REPLY_CHANGED, text, review };
  }
}
