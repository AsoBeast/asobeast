import { ACTION_RULE_TITLES } from "@asobeast/shared";
import type {
  ActionRule,
  DraftActionPreview,
  DraftPreviewedAction,
} from "@asobeast/shared";
import { FIELD_NAME } from "@/components/actions/placement-copy";
import { formatCountry, formatNumber } from "@/lib/format";
import type { KeywordListTone } from "./DraftKeywordList";

export type DraftActionList = keyof DraftActionPreview;

export const DRAFT_ACTION_LISTS: readonly {
  list: DraftActionList;
  verb: string;
  title: string;
  tone: KeywordListTone;
}[] = [
  { list: "resolves", verb: "resolves", title: "Resolves", tone: "up" },
  { list: "opens", verb: "opens", title: "Opens", tone: "down" },
  { list: "held", verb: "holds", title: "Held", tone: "plain" },
];

export interface DraftActionCount {
  text: string;
  tone: KeywordListTone;
}

const capitalized = (text: string): string =>
  `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

export function draftActionCounts(
  actions: DraftActionPreview,
): DraftActionCount[] {
  return DRAFT_ACTION_LISTS.filter(({ list }) => actions[list].length > 0).map(
    ({ list, verb, tone }, index) => {
      const count = actions[list].length;
      if (index > 0) return { text: `${verb} ${formatNumber(count)}`, tone };
      const noun = count === 1 ? "action" : "actions";
      return {
        text: `${capitalized(verb)} ${formatNumber(count)} ${noun}`,
        tone,
      };
    },
  );
}

export const NO_ACTION_CHANGES = "No action changes";

export function draftActionsLine(
  actions: DraftActionPreview | undefined,
): string | null {
  if (!actions) return null;
  const counts = draftActionCounts(actions);
  if (counts.length === 0) return NO_ACTION_CHANGES;
  return counts.map((count) => count.text).join(" · ");
}

const KEYWORD_VERB: Partial<Record<ActionRule, string>> = {
  "keyword.add_uncovered": "Add",
  "keyword.push_to_top10": "Strengthen",
};

export interface DraftActionLabel {
  verb: string;
  keyword: string | null;
}

export function draftActionLabel(
  action: DraftPreviewedAction,
): DraftActionLabel {
  const keywordVerb = KEYWORD_VERB[action.rule];
  if (keywordVerb && action.keyword) {
    return { verb: keywordVerb, keyword: action.keyword };
  }
  if (action.rule === "metadata.fix_lint" && action.field) {
    return { verb: `Fix the ${FIELD_NAME[action.field]}`, keyword: null };
  }
  return { verb: ACTION_RULE_TITLES[action.rule], keyword: null };
}

export function draftActionCaption(
  action: DraftPreviewedAction,
  showCountry: boolean,
): string {
  const field =
    action.field && KEYWORD_VERB[action.rule]
      ? capitalized(FIELD_NAME[action.field])
      : null;
  return [field, showCountry ? formatCountry(action.country) : null]
    .filter((part): part is string => part !== null)
    .join(" · ");
}
