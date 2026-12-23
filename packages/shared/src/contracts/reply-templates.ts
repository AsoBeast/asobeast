import type { Store } from '../index';
import { countChars } from '../aso/limits';
import { REVIEW_REPLY_MAX_CHARS } from './reviews';

export const REVIEW_REPLY_VARIABLES = ['author', 'app', 'version'] as const;
export type ReviewReplyVariable = (typeof REVIEW_REPLY_VARIABLES)[number];

export const REVIEW_REPLY_TEMPLATES_MAX = 50;
export const REVIEW_REPLY_TEMPLATE_NAME_MAX = 60;

export interface ReviewReplyTemplate {
  id: string;
  name: string;
  text: string;
  store: Store | null;
  createdAt: string;
  updatedAt: string;
}

export interface ReviewReplyTemplateList {
  templates: ReviewReplyTemplate[];
}

export interface CreateReviewReplyTemplateRequest {
  name: string;
  text: string;
  store?: Store | null;
}

export interface UpdateReviewReplyTemplateRequest {
  name?: string;
  text?: string;
  store?: Store | null;
}

export type ReviewReplyValues = Record<ReviewReplyVariable, string | null>;

export interface FilledReplyTemplate {
  text: string;
  missing: ReviewReplyVariable[];
}

const STRAY_BRACE = /[{}｛｝]/;
const BRACE_GROUP = /\{([^{}]*)\}/g;

const PLAY_PLACEHOLDER_AUTHOR = /google/i;

const isReplyVariable = (word: string): word is ReviewReplyVariable =>
  REVIEW_REPLY_VARIABLES.some((variable) => variable === word);

const wordsInBraces = (text: string): string[] =>
  Array.from(text.matchAll(BRACE_GROUP), ([, word]) => word);

export function reviewerName(
  store: Store,
  userName: string | null,
): string | null {
  const name = userName?.trim() || null;
  const isPlaceholder =
    name !== null &&
    store === 'GOOGLE_PLAY' &&
    PLAY_PLACEHOLDER_AUTHOR.test(name);
  return isPlaceholder ? null : name;
}

export function unknownReplyVariables(text: string): string[] {
  return [
    ...new Set(wordsInBraces(text).filter((word) => !isReplyVariable(word))),
  ];
}

export const hasStrayBrace = (text: string): boolean =>
  STRAY_BRACE.test(text.replace(BRACE_GROUP, ''));

export function replyTemplateProblem(text: string): string | null {
  if (countChars(text.trim()) > REVIEW_REPLY_MAX_CHARS) {
    return `A template can have at most ${REVIEW_REPLY_MAX_CHARS} characters`;
  }
  const [unknown] = unknownReplyVariables(text);
  if (unknown !== undefined) {
    return `{${unknown}} is not a variable. Use {author}, {app} or {version}.`;
  }
  return hasStrayBrace(text)
    ? 'Braces are only for variables. Write {author}, {app} or {version}.'
    : null;
}

export function replyVariablesIn(text: string): ReviewReplyVariable[] {
  const words = wordsInBraces(text);
  return REVIEW_REPLY_VARIABLES.filter((variable) => words.includes(variable));
}

export function fillReplyTemplate(
  text: string,
  values: ReviewReplyValues,
): FilledReplyTemplate {
  const valueOf = (variable: ReviewReplyVariable) =>
    values[variable]?.trim() || null;
  return {
    text: text
      .replace(
        BRACE_GROUP,
        (token, word: string) =>
          (isReplyVariable(word) && valueOf(word)) || token,
      )
      .trim(),
    missing: replyVariablesIn(text).filter(
      (variable) => valueOf(variable) === null,
    ),
  };
}
