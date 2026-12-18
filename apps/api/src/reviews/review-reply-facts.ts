export interface ReviewVersion {
  score: number;
  reviewedAt: Date | null;
}

export interface ReplyFacts {
  firstRepliedAt: Date;
  scoreAtReply: number;
}

export function firstReplyFacts(
  repliedAt: Date | null | undefined,
  newestFirst: readonly ReviewVersion[],
): ReplyFacts | undefined {
  if (!repliedAt) return undefined;
  const answered = newestFirst.find(
    ({ reviewedAt }) => reviewedAt !== null && reviewedAt <= repliedAt,
  );
  return (
    answered && { firstRepliedAt: repliedAt, scoreAtReply: answered.score }
  );
}
