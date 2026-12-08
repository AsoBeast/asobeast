"use client";

import { Fragment, useId } from "react";
import Link from "next/link";
import type {
  DraftActionPreview,
  DraftPreviewedAction,
} from "@asobeast/shared";
import { actionDetailHref } from "@/components/actions/action-links";
import { LIST_HEAD } from "@/components/layout/panel-classes";
import { DirectionArrow } from "@/components/ui/delta-chip";
import { InfoTip } from "@/components/ui/info-tip";
import { useRemovalFocusRecovery } from "@/lib/focus-handoff";
import { formatNumber } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  DRAFT_ACTION_LISTS,
  draftActionCaption,
  draftActionCounts,
  draftActionLabel,
  NO_ACTION_CHANGES,
} from "./draft-actions";
import { TONE_TEXT, type KeywordListTone } from "./DraftKeywordList";

function ListingChecksTip() {
  return (
    <InfoTip
      label="About listing checks only"
      title="What the draft is checked against"
      summary="The draft runs through the same listing checks as the Action Center: keywords to add, keywords to move into a stronger field and text that breaks a store rule. Rank, review and conversion actions are not previewed, because a draft does not change them."
    />
  );
}

function ActionName({ action }: { action: DraftPreviewedAction }) {
  const { verb, keyword } = draftActionLabel(action);
  return (
    <span className="flex min-w-0 items-baseline gap-1">
      <span className="shrink-0">{verb}</span>
      {keyword ? (
        <span translate="no" dir="auto" title={keyword} className="truncate">
          {`"${keyword}"`}
        </span>
      ) : null}
    </span>
  );
}

function ActionRow({
  appId,
  action,
  showCountry,
}: {
  appId: string;
  action: DraftPreviewedAction;
  showCountry: boolean;
}) {
  const caption = draftActionCaption(action, showCountry);
  const link = useRemovalFocusRecovery<HTMLAnchorElement>();
  return (
    <li className="flex min-h-9 flex-wrap items-center justify-between gap-x-3 py-1 text-dense">
      {action.actionId ? (
        <Link
          ref={link}
          href={actionDetailHref(appId, action.actionId)}
          className="flex min-w-0 basis-40 grow rounded-sm font-medium link-underline outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ActionName action={action} />
        </Link>
      ) : (
        <span className="flex min-w-0 basis-40 grow font-medium">
          <ActionName action={action} />
        </span>
      )}
      {caption ? (
        <span className="ml-auto text-right text-caption text-faint-foreground">
          {caption}
        </span>
      ) : null}
    </li>
  );
}

function ActionGroup({
  appId,
  title,
  tone,
  actions,
  showCountry,
}: {
  appId: string;
  title: string;
  tone: KeywordListTone;
  actions: DraftPreviewedAction[];
  showCountry: boolean;
}) {
  const headingId = useId();
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      <h4 id={headingId} className={cn(LIST_HEAD, "flex items-center gap-2")}>
        {tone === "plain" ? null : (
          <DirectionArrow way={tone} className={TONE_TEXT[tone]} />
        )}
        <span className={TONE_TEXT[tone]}>{title}</span>
        <span className="numeric font-normal">
          {formatNumber(actions.length)}
        </span>
      </h4>
      <ul aria-labelledby={headingId} className="flex list-none flex-col p-0">
        {actions.map((action, index) => (
          <ActionRow
            key={
              action.actionId ??
              `${action.rule}:${action.country}:${action.keyword ?? action.field ?? ""}:${index}`
            }
            appId={appId}
            action={action}
            showCountry={showCountry}
          />
        ))}
      </ul>
    </div>
  );
}

export function DraftActionList({
  appId,
  actions,
  showCountry,
}: {
  appId: string;
  actions: DraftActionPreview;
  showCountry: boolean;
}) {
  const headingId = useId();
  const counts = draftActionCounts(actions);
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="flex flex-col gap-2 border-t border-border-subtle px-2 pt-3"
    >
      <h3 id={headingId} className={cn(LIST_HEAD, "flex items-center gap-1")}>
        <span className="text-foreground">Action Center</span>
        <span className="font-normal">Listing checks only</span>
        <ListingChecksTip />
      </h3>
      <p role="status" className="text-body">
        {counts.length === 0 ? (
          <span className="text-muted-foreground">{NO_ACTION_CHANGES}</span>
        ) : (
          counts.map((count, index) => (
            <Fragment key={count.text}>
              {index > 0 ? (
                <span className="text-faint-foreground">{" · "}</span>
              ) : null}
              <span className={TONE_TEXT[count.tone]}>{count.text}</span>
            </Fragment>
          ))
        )}
      </p>
      {DRAFT_ACTION_LISTS.map(({ list, title, tone }) => (
        <ActionGroup
          key={list}
          appId={appId}
          title={title}
          tone={tone}
          actions={actions[list]}
          showCountry={showCountry}
        />
      ))}
    </div>
  );
}
