"use client";

import { useQuery } from "@tanstack/react-query";
import { appsOptions, workspaceReplyStatsOptions } from "@/lib/queries";
import { ReplyStats } from "../ReplyStats";
import {
  appsInView,
  queueStatsFilters,
  type ReviewQueueView,
} from "./queue-view";
import { useUnseenReplies } from "./use-unseen-replies";

const UNSEEN_NOTE =
  "Replies written in App Store Connect are not counted for every app here.";

export function QueueReplyStats({ view }: { view: ReviewQueueView }) {
  const read = useQuery(workspaceReplyStatsOptions(queueStatsFilters(view)));
  const { data: apps = [] } = useQuery(appsOptions);
  const { unseen } = useUnseenReplies(appsInView(apps, view));

  return <ReplyStats read={read} unseenNote={unseen ? UNSEEN_NOTE : null} />;
}
