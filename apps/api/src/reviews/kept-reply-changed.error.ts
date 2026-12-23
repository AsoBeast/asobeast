import {
  KEPT_REPLY_CHANGED,
  type KeptReplyChangedDetail,
  type ReviewItem,
} from '@asobeast/shared';

const CHANGED =
  'The saved reply is not the one this page showed, so nothing was saved or posted. Read it, then try again.';
const DISCARDED =
  'The saved reply was discarded, so nothing was saved or posted. Reload the page, then try again.';

export class KeptReplyChangedError extends Error {
  readonly detail: KeptReplyChangedDetail;

  constructor(review: ReviewItem) {
    const text = review.reply?.text.trim() || null;
    super(text === null ? DISCARDED : CHANGED);
    this.name = 'KeptReplyChangedError';
    this.detail = { code: KEPT_REPLY_CHANGED, text, review };
  }
}
