"use client";

import {
  createContext,
  Fragment,
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CHANGE_FIELD_LABELS,
  isChangeTextField,
  type ChangeEventItem,
  type ChangeTextField,
  type ChangeTextComparison,
} from "@asobeast/shared";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { isNotFound } from "@/lib/api";
import { formatCountry, formatDayMonth } from "@/lib/format";
import { appKeys, changeTextOptions } from "@/lib/queries";
import { CHANGE_TEXT_SHEET_KEY, changeTextParser } from "@/lib/search-params";
import { useUrlSheet } from "@/lib/use-url-sheet";
import { dayOf } from "./change-fields";
import { diffChangeText } from "./change-text-diff";
import {
  changeTextCloseTarget,
  changeTextSheetTitle,
  findEventInCachedChanges,
  missingBeforeSentence,
} from "./change-text-labels";

export interface ChangeTextSheetController {
  open: (event: ChangeEventItem, trigger?: HTMLElement | null) => void;
}

export const ChangeTextSheetContext =
  createContext<ChangeTextSheetController | null>(null);

type TextRead = ReturnType<typeof useChangeText>;

const useChangeText = (appId: string, eventId: string, enabled: boolean) =>
  useQuery({
    ...changeTextOptions(appId, eventId),
    enabled: enabled && eventId !== "",
  });

const waitsForConnection = (read: TextRead): boolean =>
  read.data === undefined && read.fetchStatus === "paused";

const isUnavailable = (read: TextRead): boolean =>
  isNotFound(read.error) || failedRead(read) || waitsForConnection(read);

function findCachedChangeEvent(
  client: ReturnType<typeof useQueryClient>,
  appId: string,
  eventId: string,
): ChangeEventItem | null {
  if (eventId === "") return null;
  return findEventInCachedChanges(
    client.getQueriesData({ queryKey: appKeys.changesRoot(appId) }),
    eventId,
  );
}

function fallbackDescription(read: TextRead): string {
  if (read.data) {
    return `${CHANGE_FIELD_LABELS[read.data.field]} stored for this change.`;
  }
  return isUnavailable(read)
    ? "Stored text of one listing change."
    : "Loading the stored text.";
}

function ChangeTextSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading text"
      className="flex flex-col gap-2.5"
    >
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-4 w-11/12" />
      <Skeleton className="h-4 w-5/6" />
      <Skeleton className="h-4 w-4/5" />
      <Skeleton className="h-4 w-2/3" />
    </div>
  );
}

const TRAILING_BREAKS = /\n+$/;

function splitTrailingBreaks(text: string): [string, string] {
  const match = text.match(TRAILING_BREAKS);
  if (!match || match.index === undefined) return [text, ""];
  return [text.slice(0, match.index), match[0]];
}

const REMOVED_MARK =
  "rounded-sm bg-signal-down-subtle px-0.5 text-destructive line-through decoration-destructive decoration-1 [box-decoration-break:clone]";

const ADDED_MARK =
  "rounded-sm bg-success-subtle px-0.5 text-success underline decoration-success decoration-2 underline-offset-2 [box-decoration-break:clone]";

function ChangeTextComparisonBody({
  data,
  event,
}: {
  data: ChangeTextComparison;
  event: ChangeEventItem | null;
}) {
  const parts = useMemo(
    () =>
      data.before === null ? null : diffChangeText(data.before, data.after),
    [data.before, data.after],
  );

  if (parts === null) {
    return (
      <div className="flex flex-col gap-3">
        <p className="text-dense text-muted-foreground">
          <span>{missingBeforeSentence(data.field, event)}</span>
        </p>
        <p
          dir="auto"
          data-slot="change-text-body"
          className="min-w-0 whitespace-pre-wrap wrap-anywhere text-body leading-relaxed text-foreground"
        >
          <span>{data.after}</span>
        </p>
      </div>
    );
  }

  return (
    <div
      dir="auto"
      data-slot="change-text-body"
      className="min-w-0 whitespace-pre-wrap wrap-anywhere text-body leading-relaxed text-foreground"
    >
      {parts.map((part, index) => {
        const [body, trailingBreaks] = splitTrailingBreaks(part.text);
        return (
          <Fragment key={index}>
            {body.length > 0 ? (
              part.kind === "removed" ? (
                <del className={REMOVED_MARK}>
                  <span>{body}</span>
                </del>
              ) : part.kind === "added" ? (
                <ins className={ADDED_MARK}>
                  <span>{body}</span>
                </ins>
              ) : (
                <span>{body}</span>
              )
            ) : null}
            {trailingBreaks.length > 0 ? <span>{trailingBreaks}</span> : null}
          </Fragment>
        );
      })}
    </div>
  );
}

function ChangeTextSheetBody({
  read,
  event,
  onClose,
}: {
  read: TextRead;
  event: ChangeEventItem | null;
  onClose: () => void;
}) {
  if (read.data) {
    return <ChangeTextComparisonBody data={read.data} event={event} />;
  }
  if (isNotFound(read.error)) {
    return (
      <div className="flex flex-col items-start gap-3 text-dense">
        <p>
          <span>The stored text for this change is no longer available.</span>
        </p>
        <Button variant="outline" size="sm" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  }
  if (failedRead(read)) {
    return (
      <InlineQueryError
        message="The text for this change could not be loaded."
        read={read}
      />
    );
  }
  if (waitsForConnection(read)) {
    return (
      <p role="status" className="text-dense text-muted-foreground">
        <span>
          You are offline. The text loads when the connection is back.
        </span>
      </p>
    );
  }
  return <ChangeTextSkeleton />;
}

function SheetMetaDescription({
  event,
  read,
}: {
  event: ChangeEventItem | null;
  read: TextRead;
}) {
  if (event) {
    const facts = [
      event.country ? formatCountry(event.country) : null,
      formatDayMonth(dayOf(event)),
    ].filter((part): part is string => part !== null);

    return (
      <SheetDescription className="flex flex-wrap items-center gap-x-1.5 text-dense text-muted-foreground">
        <bdi className="font-medium text-foreground wrap-anywhere">
          {event.appName ?? "Unknown app"}
        </bdi>
        {facts.map((fact) => (
          <span key={fact}>{`· ${fact}`}</span>
        ))}
      </SheetDescription>
    );
  }

  return (
    <SheetDescription className="text-dense text-muted-foreground">
      <span>{fallbackDescription(read)}</span>
    </SheetDescription>
  );
}

function ChangeTextSheetDialog({
  appId,
  shownId,
  event,
  onClose,
  openerOf,
}: {
  appId: string;
  shownId: string;
  event: ChangeEventItem | null;
  onClose: () => void;
  openerOf: (eventId: string) => HTMLElement | null;
}) {
  const [last, setLast] = useState<{
    id: string;
    event: ChangeEventItem | null;
  }>({ id: shownId, event });

  if (
    shownId !== "" &&
    (shownId !== last.id || (event !== null && event !== last.event))
  ) {
    setLast({ id: shownId, event });
  }

  const isOpen = shownId !== "";
  const activeId = isOpen ? shownId : last.id;
  const activeEvent = isOpen ? event : last.event;
  const read = useChangeText(appId, activeId, isOpen);
  const knownField: ChangeTextField | null =
    activeEvent && isChangeTextField(activeEvent.field)
      ? activeEvent.field
      : (read.data?.field ?? null);
  const title = changeTextSheetTitle(knownField, activeEvent);

  return (
    <Sheet
      open={isOpen}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <SheetContent
        side="right"
        className="w-full gap-0 p-0 sm:max-w-xl"
        onCloseAutoFocus={(focusEvent) => {
          const target = changeTextCloseTarget(
            document,
            last.id,
            openerOf(last.id),
          );
          if (!target) return;
          focusEvent.preventDefault();
          target.focus();
        }}
      >
        <SheetHeader className="border-b border-border-subtle px-4 pt-4 pr-12 pb-4">
          <SheetTitle className="wrap-anywhere pr-2">
            <span>{title}</span>
          </SheetTitle>
          <SheetMetaDescription event={activeEvent} read={read} />
        </SheetHeader>
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4">
          {activeId !== "" ? (
            <ChangeTextSheetBody
              read={read}
              event={activeEvent}
              onClose={onClose}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function ChangeTextSheetProvider({
  appId,
  children,
}: {
  appId: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  const {
    shownId,
    open: openUrl,
    close,
  } = useUrlSheet(CHANGE_TEXT_SHEET_KEY, changeTextParser);
  const [opened, setOpened] = useState<ChangeEventItem | null>(null);
  const openerRef = useRef<{ id: string; element: HTMLElement } | null>(null);

  useIsFetching({ queryKey: appKeys.changesRoot(appId) });

  const open = useCallback(
    (event: ChangeEventItem, trigger?: HTMLElement | null) => {
      openerRef.current = trigger ? { id: event.id, element: trigger } : null;
      setOpened(event);
      void openUrl(event.id);
    },
    [openUrl],
  );

  const controller = useMemo<ChangeTextSheetController>(
    () => ({ open }),
    [open],
  );

  const event =
    shownId === ""
      ? null
      : opened?.id === shownId
        ? opened
        : findCachedChangeEvent(client, appId, shownId);

  const openerOf = useCallback(
    (eventId: string) =>
      openerRef.current?.id === eventId ? openerRef.current.element : null,
    [],
  );

  return (
    <ChangeTextSheetContext value={controller}>
      {children}
      <ChangeTextSheetDialog
        appId={appId}
        shownId={shownId}
        event={event}
        onClose={close}
        openerOf={openerOf}
      />
    </ChangeTextSheetContext>
  );
}
