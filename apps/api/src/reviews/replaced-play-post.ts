import type { ReviewResult } from '../store-providers/types';
import { CLOCK_SLACK_MS, sameReplyText } from './app-store-reply-changes';

export interface StoredPost {
  postedAt: Date | null;
  postedText: string | null;
}

export function isPostReplaced(
  post: StoredPost | null,
  { repliedAt, replyText }: Pick<ReviewResult, 'repliedAt' | 'replyText'>,
): boolean {
  if (!post?.postedAt || !repliedAt || !replyText) return false;
  return (
    repliedAt.getTime() > post.postedAt.getTime() + CLOCK_SLACK_MS &&
    !sameReplyText(replyText, post.postedText)
  );
}
