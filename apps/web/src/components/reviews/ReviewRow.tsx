"use client";

import type { ReactNode } from "react";
import {
  storefrontLanguage,
  type ReviewItem,
  type Store,
} from "@asobeast/shared";
import { Button } from "@/components/ui/button";
import { useViewerZone } from "@/lib/use-viewer-zone";
import { ReplyComposer } from "./ReplyComposer";
import { ReviewCard } from "./ReviewCard";
import { reviewActionLabel, type ReviewTwin } from "./review-subject";

export interface ReviewRowApp {
  id: string;
  name: string | null;
  store: Store;
  storeAppId: string;
  country: string;
}

export interface ReviewRowProps {
  app: ReviewRowApp;
  review: ReviewItem;
  twin?: ReviewTwin;
  open: boolean;
  focusReply?: boolean;
  identity?: ReactNode;
  onOpen: () => void;
  onClose: () => void;
  onNext?: () => void | Promise<void>;
}

export function ReviewRow({
  app,
  review,
  twin,
  open,
  focusReply = false,
  identity,
  onOpen,
  onClose,
  onNext,
}: ReviewRowProps) {
  const zone = useViewerZone();
  const replied = Boolean(review.reply?.text);
  return (
    <ReviewCard
      appId={app.id}
      store={app.store}
      fallbackLanguage={storefrontLanguage(app.country)}
      review={review}
      twin={twin}
      open={open}
      identity={identity}
      actions={
        open ? null : (
          <Button
            variant="outline"
            size="sm"
            className="ml-auto"
            autoFocus={focusReply}
            data-reply-to={review.id}
            aria-label={reviewActionLabel(
              replied ? "Edit reply to" : "Reply to",
              review,
              zone,
              twin,
            )}
            onClick={onOpen}
          >
            {replied ? "Edit reply" : "Reply"}
          </Button>
        )
      }
    >
      {open ? (
        <ReplyComposer
          appId={app.id}
          review={review}
          store={app.store}
          storeAppId={app.storeAppId}
          appName={app.name}
          onClose={onClose}
          onNext={onNext}
        />
      ) : null}
    </ReviewCard>
  );
}
