import {
  KEPT_REPLY_CHANGED,
  type KeptReplyChangedDetail,
  type ReviewItem,
} from '@asobeast/shared';

const CHANGED =
  'The saved reply is not the one this page showed, so nothing was posted. Read it, then post again.';
const DISCARDED =
  'The saved reply was discarded, so nothing was posted. Save a reply, then post again.';

export class KeptReplyChangedError extends Error {
  readonly detail: KeptReplyChangedDetail;

  constructor(review: ReviewItem) {
    const text = review.reply?.text.trim() || null;
    super(text === null ? DISCARDED : CHANGED);
    this.name = 'KeptReplyChangedError';
    this.detail = { code: KEPT_REPLY_CHANGED, text, review };
  }
}
