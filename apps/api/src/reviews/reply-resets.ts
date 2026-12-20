export const REPLY_WITHDRAWN = {
  postedAt: null,
  postedText: null,
  postState: null,
  postedByUserId: null,
  repliedAt: null,
};

export const REPLY_UNPOSTED = { ...REPLY_WITHDRAWN, storeResponseId: null };

export const REVIEW_UNANSWERED = {
  repliedAt: null,
  replyText: null,
  firstRepliedAt: null,
  scoreAtReply: null,
};
