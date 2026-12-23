"use client";

import { useId, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  REVIEW_THEME_KINDS,
  type ReviewTheme,
  type ReviewThemeKind,
  type ReviewThemesComparison,
} from "@asobeast/shared";
import {
  failedRead,
  InlineQueryError,
} from "@/components/layout/InlineQueryError";
import {
  LIST_HEAD,
  PANEL_ACTION,
  PANEL_HEADER,
} from "@/components/layout/panel-classes";
import {
  Card,
  CardAction,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { InfoTip } from "@/components/ui/info-tip";
import { formatNumber, pluralize } from "@/lib/format";
import { reviewThemesOptions } from "@/lib/queries";
import { cn } from "@/lib/utils";
import {
  BREAKDOWN_BUTTON_ROW,
  BREAKDOWN_STATIC_ROW,
  BreakdownBar,
} from "./breakdown";
import { themeFilters } from "./review-filters";
import { phraseQuery, quotedPhrase } from "./review-search";
import { themesSummary } from "./review-themes-summary";
import { changeWords, comparisonNote, shareWords } from "./theme-change-words";
import { useReviewView } from "./use-review-view";

const KIND_LABELS: Record<ReviewThemeKind, string> = {
  complaint: "Complaints",
  praise: "Praise",
};

const THEMES_GUIDE =
  "https://docs.asobeast.com/guides/reviews#see-what-people-mention";

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_4.5rem] gap-3 px-2";

const TWO_LINE_ROW = "h-auto py-1.5 sm:h-auto";

function themeDetail(theme: ReviewTheme, negativeScoreMax: number): string {
  return `in ${pluralize(theme.mentions, "review")}, ${formatNumber(theme.negative)} at ${pluralize(negativeScoreMax, "star")} or less`;
}

function ThemeGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const labelId = useId();
  return (
    <div className="flex flex-col">
      <h3 id={labelId} className="flex h-8 items-center px-2 text-label">
        {label}
      </h3>
      <ul aria-labelledby={labelId} className="flex list-none flex-col p-0">
        {children}
      </ul>
    </div>
  );
}

function ThemeName({
  phrase,
  words,
}: {
  phrase: string;
  words: string | null;
}) {
  return (
    <span className="relative flex min-w-0 flex-col">
      <span className="truncate font-medium">{phrase}</span>
      {words ? (
        <span className="numeric text-caption text-muted-foreground">
          {words}
        </span>
      ) : null}
    </span>
  );
}

function ThemeRow({
  theme,
  words,
  share,
  negativeScoreMax,
  selected,
  onSelect,
}: {
  theme: ReviewTheme;
  words: string | null;
  share: number;
  negativeScoreMax: number;
  selected: boolean;
  onSelect: (phrase: string) => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={() => onSelect(selected ? "" : phraseQuery(theme.phrase))}
      className={cn(COLUMNS, BREAKDOWN_BUTTON_ROW, words && TWO_LINE_ROW)}
    >
      <BreakdownBar share={share} />
      <ThemeName phrase={theme.phrase} words={words} />
      <span aria-hidden className="numeric relative text-right">
        {formatNumber(theme.mentions)}
      </span>
      <span className="sr-only">{themeDetail(theme, negativeScoreMax)}</span>
    </button>
  );
}

function FadedThemes({ comparison }: { comparison: ReviewThemesComparison }) {
  return (
    <ThemeGroup label="Faded">
      {comparison.faded.map((theme) => (
        <li
          key={theme.phrase}
          className={cn("px-2", BREAKDOWN_STATIC_ROW, TWO_LINE_ROW)}
        >
          <ThemeName
            phrase={theme.phrase}
            words={`${theme.kind} · ${shareWords(theme, comparison)}`}
          />
        </li>
      ))}
    </ThemeGroup>
  );
}

export function ReviewMentions({ id }: { id: string }) {
  const headingId = useId();
  const { view, query, setQuery } = useReviewView();
  const themes = useQuery(reviewThemesOptions(id, themeFilters(view)));
  const { data } = themes;
  const failed = failedRead(themes);
  const comparison = data?.comparison;
  const hasFaded = Boolean(comparison?.faded.length);
  if (!failed && !data?.themes.length && !hasFaded) return null;
  const note = comparisonNote(comparison);
  const active = quotedPhrase(query);
  const largest = Math.max(
    1,
    ...(data?.themes ?? []).map((theme) => theme.mentions),
  );

  return (
    <section aria-labelledby={headingId}>
      <Card>
        <CardHeader className={PANEL_HEADER}>
          <CardTitle asChild>
            <h2 id={headingId}>What people mention</h2>
          </CardTitle>
          {data ? (
            <CardAction className={PANEL_ACTION}>
              <InfoTip
                label="About what people mention"
                title="What people mention"
                summary={themesSummary({
                  negativeScoreMax: data.negativeScoreMax,
                  reviews: data.reviews,
                  sort: view.sort,
                  compared: Boolean(comparison),
                })}
              >
                <a
                  href={THEMES_GUIDE}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-foreground link-underline"
                >
                  Read how themes are found
                </a>
              </InfoTip>
            </CardAction>
          ) : null}
        </CardHeader>
        {data ? (
          <>
            <CardContent className="flex flex-col gap-1 px-2">
              {data.themes.length > 0 ? (
                <div aria-hidden className={cn(COLUMNS, LIST_HEAD)}>
                  <span>Phrase</span>
                  <span className="text-right">Reviews</span>
                </div>
              ) : null}
              {REVIEW_THEME_KINDS.map((kind) => {
                const rows = data.themes.filter((theme) => theme.kind === kind);
                if (rows.length === 0) return null;
                return (
                  <ThemeGroup key={kind} label={KIND_LABELS[kind]}>
                    {rows.map((theme) => (
                      <li key={theme.phrase}>
                        <ThemeRow
                          theme={theme}
                          words={changeWords(theme, comparison)}
                          share={theme.mentions / largest}
                          negativeScoreMax={data.negativeScoreMax}
                          selected={
                            active === quotedPhrase(phraseQuery(theme.phrase))
                          }
                          onSelect={(next) => void setQuery(next || null)}
                        />
                      </li>
                    ))}
                  </ThemeGroup>
                );
              })}
              {comparison && hasFaded ? (
                <FadedThemes comparison={comparison} />
              ) : null}
            </CardContent>
            <CardFooter className="flex-col items-start gap-1">
              <span>
                {`From ${pluralize(data.reviews, "review")} matching the filters`}
              </span>
              {note ? <span>{note}</span> : null}
            </CardFooter>
          </>
        ) : (
          <CardContent>
            <InlineQueryError
              message="Could not load what people mention."
              read={themes}
            />
          </CardContent>
        )}
      </Card>
    </section>
  );
}
