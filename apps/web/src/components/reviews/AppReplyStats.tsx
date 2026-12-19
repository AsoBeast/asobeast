"use client";

import { useQuery } from "@tanstack/react-query";
import { appDetailOptions, appReplyStatsOptions } from "@/lib/queries";
import type { RatingsRange } from "@/lib/ranges";
import { useUnseenReplies } from "./queue/use-unseen-replies";
import { ReplyStats } from "./ReplyStats";

const UNSEEN_NOTE =
  "Only replies posted or marked here are counted until App Store Connect reads the reviews of this app.";

export function AppReplyStats({
  id,
  since,
}: {
  id: string;
  since: RatingsRange | null;
}) {
  const { data: app } = useQuery(appDetailOptions(id));
  const own = app && !app.isCompetitor ? [app] : [];
  const read = useQuery({
    ...appReplyStatsOptions(id, since),
    enabled: own.length > 0,
  });
  const { unseen } = useUnseenReplies(own);

  if (own.length === 0) return null;
  return <ReplyStats read={read} unseenNote={unseen ? UNSEEN_NOTE : null} />;
}
