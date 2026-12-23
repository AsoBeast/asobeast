"use client";

import { useId, useRef, useState, type RefObject } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import {
  fillReplyTemplate,
  type ReviewItem,
  type ReviewReplyTemplate,
  type Store,
} from "@asobeast/shared";
import { useAuth } from "@/components/auth/use-auth";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useCloseFocusHandoff } from "@/lib/focus-handoff";
import { replyTemplatesOptions } from "@/lib/queries";
import { useBusyMenu } from "@/lib/use-busy-menu";
import { ReplaceTextDialog } from "./ReplaceTextDialog";
import {
  leftoverRange,
  templatePreview,
  templatesFor,
  templateValues,
} from "./reply-template-choices";

const REPLY_TEMPLATES_PATH = "/settings#reply-templates";

function emptyNote(loading: boolean, owner: boolean): string {
  if (loading) return "Loading templates…";
  return owner
    ? "No templates for this store yet"
    : "No templates for this store yet. The workspace owner can add them in Settings.";
}

function TemplateItem({
  template,
  onSelect,
}: {
  template: ReviewReplyTemplate;
  onSelect: () => void;
}) {
  return (
    <DropdownMenuItem
      textValue={template.name}
      onSelect={onSelect}
      className="flex-col items-stretch gap-0"
    >
      <span dir="auto" className="truncate font-medium text-foreground">
        {template.name}
      </span>
      <span dir="auto" className="truncate text-caption text-muted-foreground">
        {templatePreview(template.text)}
      </span>
    </DropdownMenuItem>
  );
}

export function ReplyTemplatesMenu({
  review,
  store,
  appName,
  text,
  busy,
  textRef,
  onFill,
}: {
  review: ReviewItem;
  store: Store;
  appName: string | null;
  text: string;
  busy: boolean;
  textRef: RefObject<HTMLTextAreaElement | null>;
  onFill: (text: string) => void;
}) {
  const read = useQuery(replyTemplatesOptions);
  const owner = useAuth().user?.role === "owner";
  const menu = useBusyMenu(busy);
  const [chosen, setChosen] = useState<ReviewReplyTemplate | null>(null);
  const [asking, setAsking] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuFocus = useCloseFocusHandoff();
  const dialogFocus = useCloseFocusHandoff();
  const noteId = useId();

  const filledWith = (template: ReviewReplyTemplate) =>
    fillReplyTemplate(template.text, templateValues({ review, store, appName }))
      .text;

  const choose = (template: ReviewReplyTemplate) => {
    const filled = filledWith(template);
    const current = text.trim();
    if (current === "" || current === filled) {
      menuFocus.handOff(textRef.current);
      onFill(filled);
      return;
    }
    setChosen(template);
    setAsking(true);
  };

  const keep = () => {
    dialogFocus.handOff(trigger.current);
    setAsking(false);
  };

  const replace = () => {
    if (!chosen) return;
    dialogFocus.handOff(textRef.current);
    onFill(filledWith(chosen));
    setAsking(false);
  };

  const selectLeftover = () => {
    const field = textRef.current;
    if (!field || document.activeElement !== field) return;
    field.setSelectionRange(...leftoverRange(field.value));
  };

  const closeMenu = (event: Event) => {
    if (!trigger.current) menuFocus.handOff(textRef.current);
    menuFocus.onCloseAutoFocus(event);
    selectLeftover();
  };

  const closeDialog = (event: Event) => {
    dialogFocus.onCloseAutoFocus(event);
    selectLeftover();
  };

  if (failedRead(read)) {
    return (
      <InlineQueryError message="Templates could not be loaded." read={read} />
    );
  }

  const listed = templatesFor(read.data?.templates ?? [], store);
  const note = listed.length === 0 ? emptyNote(!read.data, owner) : null;

  return (
    <div>
      <DropdownMenu {...menu}>
        <DropdownMenuTrigger asChild>
          <Button
            ref={trigger}
            variant="outline"
            size="sm"
            aria-disabled={busy || undefined}
          >
            Templates
            <ChevronDown aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          aria-describedby={note ? noteId : undefined}
          onCloseAutoFocus={closeMenu}
          className="w-80 max-w-(--radix-dropdown-menu-content-available-width)"
        >
          {note ? (
            <DropdownMenuLabel id={noteId} className="font-normal">
              {note}
            </DropdownMenuLabel>
          ) : null}
          {listed.map((template) => (
            <TemplateItem
              key={template.id}
              template={template}
              onSelect={() => choose(template)}
            />
          ))}
          {owner && read.data ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem asChild>
                <Link href={REPLY_TEMPLATES_PATH}>Manage templates</Link>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <ReplaceTextDialog
        name={chosen?.name ?? ""}
        open={asking}
        onKeep={keep}
        onReplace={replace}
        onCloseAutoFocus={closeDialog}
      />
    </div>
  );
}
