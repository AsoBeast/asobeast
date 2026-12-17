"use client";

import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { Copy } from "lucide-react";
import type {
  AppStoreLocalization,
  KeywordFieldSuggestion,
} from "@asobeast/shared";
import {
  SUB_HEADER,
  SUB_HEADER_COUNT,
} from "@/components/localizations/panel-rows";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { editLocalizationHref } from "@/lib/app-localizations";
import { formatList } from "@/lib/format";
import {
  suggestedKeywordField,
  type StoredKeywordField,
  type SuggestedKeywordField,
} from "@/lib/keyword-field-suggestion";
import { localizationName } from "@/lib/localizations";
import {
  KEYWORD_FIELD_SUGGESTION_NOTICE,
  leftOutNote,
} from "@/lib/suggestion-copy";

const COPIED_MS = 1500;

type ReadyField = Extract<SuggestedKeywordField, { state: "ready" }>;

function CopyField({ value }: { value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={copy}>
      <Copy aria-hidden />
      <span>{copied ? "Copied" : "Copy"}</span>
    </Button>
  );
}

function AddedTerms({ added, leftOut }: ReadyField) {
  return (
    <p className="text-caption text-faint-foreground">
      <span>Adds </span>
      <span translate="no" className="font-medium text-foreground">
        {formatList(added)}
      </span>
      {leftOut > 0 ? <span>{leftOutNote(leftOut)}</span> : null}
    </p>
  );
}

function SuggestionBody({
  field,
  words,
  editLink,
  notice,
}: {
  field: SuggestedKeywordField;
  words: string;
  editLink: ReactNode;
  notice: string;
}) {
  const ready = field.state === "ready" ? field : null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
      <div className="flex min-w-0 flex-col gap-1">
        <p translate="no" dir="auto" className="text-body wrap-anywhere">
          {ready ? ready.value : words}
        </p>
        {ready ? <AddedTerms {...ready} /> : null}
      </div>
      <div className="flex items-center gap-3">
        {ready ? <CopyField value={ready.value} /> : null}
        {editLink}
      </div>
      <p className="basis-full text-caption text-muted-foreground">{notice}</p>
    </div>
  );
}

interface SuggestionProps {
  suggestion: KeywordFieldSuggestion;
  stored: StoredKeywordField;
  editLink?: ReactNode;
  heading?: "h2" | "h3";
}

function KeywordFieldSuggestionSection({
  suggestion,
  stored,
  editLink = null,
  heading: Heading = "h3",
}: SuggestionProps) {
  const headingId = useId();
  const field = suggestedKeywordField(stored, suggestion);

  return (
    <section aria-labelledby={headingId}>
      <Heading id={headingId} className={SUB_HEADER}>
        <span>
          {`Suggested keyword field${
            suggestion.localization
              ? ` · ${localizationName(suggestion.localization)}`
              : ""
          }`}
        </span>
        {field.state === "ready" ? (
          <span className={SUB_HEADER_COUNT}>
            {`${field.charactersUsed}/${suggestion.charactersLimit}`}
          </span>
        ) : null}
      </Heading>
      {field.state === "covered" ? (
        <p className="px-4 py-3 text-dense text-muted-foreground">
          No other tracked keyword to add.
        </p>
      ) : (
        <SuggestionBody
          field={field}
          words={formatList(suggestion.addedTerms)}
          editLink={editLink}
          notice={KEYWORD_FIELD_SUGGESTION_NOTICE[field.state]}
        />
      )}
    </section>
  );
}

export function KeywordFieldSuggestionRow({
  id,
  localization,
  suggestion,
  stored,
}: {
  id: string;
  localization: AppStoreLocalization;
  suggestion: KeywordFieldSuggestion;
  stored: StoredKeywordField;
}) {
  return (
    <KeywordFieldSuggestionSection
      suggestion={suggestion}
      stored={stored}
      editLink={
        stored === "unlisted" ? null : (
          <Link
            href={editLocalizationHref(id, localization)}
            className="text-dense text-foreground link-underline"
          >
            Edit this keyword field
          </Link>
        )
      }
    />
  );
}

export function KeywordFieldSuggestionCard({
  suggestion,
}: {
  suggestion: KeywordFieldSuggestion;
}) {
  return (
    <Card className="gap-0 py-0">
      <KeywordFieldSuggestionSection
        suggestion={suggestion}
        stored="unknown"
        heading="h2"
      />
    </Card>
  );
}
