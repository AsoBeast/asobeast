"use client";

import { useRef, useState, type MouseEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Pencil, Plus } from "lucide-react";
import type { ReviewReplyTemplate } from "@asobeast/shared";
import { useAuth } from "@/components/auth/use-auth";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import { Button } from "@/components/ui/button";
import { pluralize, storeLabel } from "@/lib/format";
import { replyTemplatesOptions } from "@/lib/queries";
import { AlertChannelEmpty } from "./alert-channel/AlertChannelCard";
import { DeleteReplyTemplateButton } from "./DeleteReplyTemplateButton";
import { REPLY_TEMPLATE_EXAMPLES } from "./reply-template-form";
import {
  ReplyTemplateDialog,
  type ReplyTemplateDraft,
} from "./ReplyTemplateDialog";
import { PanelBody, SettingsPanel } from "./SettingsPanel";
import { PanelSkeleton } from "./skeletons";

type OpenForm = (
  event: MouseEvent<HTMLButtonElement>,
  draft: ReplyTemplateDraft,
) => void;

const BLANK: ReplyTemplateDraft = { id: null, name: "", text: "", store: null };

function TemplateRow({
  template,
  onEdit,
}: {
  template: ReviewReplyTemplate;
  onEdit: OpenForm | null;
}) {
  return (
    <li className="flex items-start justify-between gap-3 border-b border-border-subtle px-(--card-spacing) py-3 last:border-b-0">
      <div className="flex min-w-0 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-dense">
          <span dir="auto" className="min-w-0 font-medium wrap-anywhere">
            {template.name}
          </span>
          <span className="text-caption text-faint-foreground">
            {template.store ? storeLabel(template.store) : "Both stores"}
          </span>
        </p>
        <p
          dir="auto"
          className="line-clamp-2 text-caption wrap-anywhere text-muted-foreground"
        >
          {template.text}
        </p>
      </div>
      {onEdit ? (
        <div className="flex shrink-0 items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`Edit ${template.name}`}
            onClick={(event) => onEdit(event, template)}
          >
            <Pencil />
          </Button>
          <DeleteReplyTemplateButton template={template} />
        </div>
      ) : null}
    </li>
  );
}

function Examples({ onPick }: { onPick: OpenForm }) {
  return (
    <PanelBody className="items-center py-8">
      <p className="text-center text-body text-muted-foreground">
        Start from an example or write your own.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {REPLY_TEMPLATE_EXAMPLES.map((example) => (
          <Button
            key={example.name}
            variant="outline"
            size="sm"
            onClick={(event) => onPick(event, { ...BLANK, ...example })}
          >
            {example.name}
          </Button>
        ))}
      </div>
    </PanelBody>
  );
}

function TemplateList({
  templates,
  onOpen,
}: {
  templates: readonly ReviewReplyTemplate[];
  onOpen: OpenForm | null;
}) {
  if (templates.length > 0) {
    return (
      <ul aria-label="Reply templates" className="flex flex-col">
        {templates.map((template) => (
          <TemplateRow key={template.id} template={template} onEdit={onOpen} />
        ))}
      </ul>
    );
  }
  return onOpen ? (
    <Examples onPick={onOpen} />
  ) : (
    <AlertChannelEmpty>
      No templates yet. The workspace owner can add them.
    </AlertChannelEmpty>
  );
}

export function ReplyTemplatesCard() {
  const read = useQuery(replyTemplatesOptions);
  const { user, isLoading } = useAuth();
  const owner = user?.role === "owner";
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(BLANK);
  const add = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const templates = read.data?.templates;

  const openForm: OpenForm = (event, next) => {
    opener.current = event.currentTarget;
    setDraft(next);
    setOpen(true);
  };

  const onSaved = () => {
    if (draft.id === null) opener.current = add.current;
    setOpen(false);
  };

  const returnFocus = (event: Event) => {
    event.preventDefault();
    const target = opener.current?.isConnected ? opener.current : add.current;
    target?.focus();
  };

  const viewerUnknown = templates?.length === 0 && isLoading;
  if (viewerUnknown || (!templates && !failedRead(read))) {
    return <PanelSkeleton title="w-32" action rows={3} />;
  }

  return (
    <>
      <SettingsPanel
        as="h2"
        title="Reply templates"
        action={
          owner ? (
            <Button
              ref={add}
              variant="outline"
              size="sm"
              onClick={(event) => openForm(event, BLANK)}
            >
              <Plus />
              Add template
            </Button>
          ) : null
        }
        footer={
          templates && templates.length > 0 ? (
            <p className="numeric">{pluralize(templates.length, "template")}</p>
          ) : null
        }
      >
        {templates ? (
          <TemplateList
            templates={templates}
            onOpen={owner ? openForm : null}
          />
        ) : (
          <PanelBody>
            <InlineQueryError
              message="Templates could not be loaded."
              read={read}
            />
          </PanelBody>
        )}
      </SettingsPanel>
      <ReplyTemplateDialog
        open={open}
        draft={draft}
        onOpenChange={setOpen}
        onSaved={onSaved}
        onCloseAutoFocus={returnFocus}
      />
    </>
  );
}
