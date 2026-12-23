import {
  countChars,
  REVIEW_REPLY_LIMITS,
  type Store,
  type UpdateReviewReplyTemplateRequest,
} from "@asobeast/shared";

export interface ReplyTemplateExample {
  name: string;
  text: string;
}

export const REPLY_TEMPLATE_EXAMPLES: readonly ReplyTemplateExample[] = [
  {
    name: "Thanks",
    text: "Thank you, {author}! We are glad you like {app}.",
  },
  {
    name: "Bug noted",
    text: "Hi {author}, thank you for telling us. We are looking into this problem and will fix it as soon as we can.",
  },
  {
    name: "Fixed since your version",
    text: "Hi {author}, thank you for your patience. We fixed this after version {version}. Please update {app} and tell us if it still happens.",
  },
  {
    name: "Billing help",
    text: "Hi {author}, we are sorry about the trouble with your payment. Please write to our support with your order number, and we will sort it out together.",
  },
];

interface TemplateFields {
  name: string;
  text: string;
  store: Store | null;
}

export function changedFields(
  before: TemplateFields,
  after: TemplateFields,
): UpdateReviewReplyTemplateRequest | null {
  const changes = {
    ...(after.name === before.name ? {} : { name: after.name }),
    ...(after.text === before.text ? {} : { text: after.text }),
    ...(after.store === before.store ? {} : { store: after.store }),
  };
  return Object.keys(changes).length > 0 ? changes : null;
}

export function playLimitNote(
  text: string,
  store: Store | null,
): string | null {
  const limit = REVIEW_REPLY_LIMITS.GOOGLE_PLAY;
  return store === "APP_STORE" || countChars(text.trim()) <= limit
    ? null
    : `Google Play shows at most ${limit} characters. A longer reply cannot be posted there.`;
}
