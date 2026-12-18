import {
  countChars,
  type ReviewItem,
  REVIEW_REPLY_MAX_CHARS,
  REVIEW_REPLY_TEMPLATE_NAME_MAX,
  REVIEW_REPLY_TEMPLATES_MAX,
  unknownReplyVariables,
  type CreateReviewReplyTemplateRequest,
  type ReviewReplyTemplate,
  type ReviewReplyTemplateList,
  type UpdateReviewReplyTemplateRequest,
} from "@asobeast/shared";
import {
  APP_1_DETAIL,
  APP_GP_DETAIL,
  DATASETS,
  utcTimestampDaysAgo,
} from "./fixtures.mts";
import { ReplyRefusal } from "./review-replies.mts";

export const REPLY_TEMPLATES_COOKIE = "e2e_reply_templates";

export const THANKS_TEMPLATE: ReviewReplyTemplate = {
  id: "template-thanks",
  name: "Thanks",
  text: "Thank you, {author}! We are glad you like {app}.",
  store: null,
  createdAt: "2026-12-01T09:00:00.000Z",
  updatedAt: "2026-12-01T09:00:00.000Z",
};

export const BUG_TEMPLATE: ReviewReplyTemplate = {
  id: "template-bug",
  name: "Bug noted",
  text: "Hi {author}, thank you for telling us about version {version}. We are looking into it.",
  store: "GOOGLE_PLAY",
  createdAt: "2026-12-02T09:00:00.000Z",
  updatedAt: "2026-12-02T09:00:00.000Z",
};

export const TEMPLATES_APP = "app-templates";
export const TEMPLATES_PLAY_APP = "app-templates-play";
export const TEMPLATES_APP_NAME = "Nimbus Notes";
export const TEMPLATES_PLAY_APP_NAME = "Tile Quest: Merge and Match 3D";

const review = (
  id: string,
  text: string,
  over: Partial<ReviewItem> = {},
): ReviewItem => ({
  id,
  reviewId: `store-${id}`,
  userName: "Jordan",
  score: 3,
  title: null,
  text,
  version: "2.1.0",
  reviewedAt: utcTimestampDaysAgo(2),
  repliedAt: null,
  replyText: null,
  reply: null,
  ...over,
});

const REVIEWS: readonly ReviewItem[] = [
  review("tpl-1", "Works well on my phone."),
  review("tpl-2", "It closes by itself.", { userName: "A Google user" }),
  review("tpl-3", "No idea which build this is.", {
    userName: null,
    version: null,
  }),
];

const REVIEW_LIST = {
  reviews: [...REVIEWS],
  total: REVIEWS.length,
  versions: ["2.1.0"],
};

DATASETS[TEMPLATES_APP] = {
  ...DATASETS["app-1"],
  detail: { ...APP_1_DETAIL, id: TEMPLATES_APP, name: TEMPLATES_APP_NAME },
  reviews: REVIEW_LIST,
};
DATASETS[TEMPLATES_PLAY_APP] = {
  ...DATASETS["app-gp"],
  detail: {
    ...APP_GP_DETAIL,
    id: TEMPLATES_PLAY_APP,
    name: TEMPLATES_PLAY_APP_NAME,
  },
  reviews: REVIEW_LIST,
};

const byName = (a: ReviewReplyTemplate, b: ReviewReplyTemplate) =>
  a.name.localeCompare(b.name);

const refuseText = (text: string): void => {
  if (text === "") throw new ReplyRefusal("text should not be empty");
  if (countChars(text) > REVIEW_REPLY_MAX_CHARS) {
    throw new ReplyRefusal(
      `A template can have at most ${REVIEW_REPLY_MAX_CHARS} characters`,
    );
  }
  const [unknown] = unknownReplyVariables(text);
  if (unknown !== undefined) {
    throw new ReplyRefusal(
      `{${unknown}} is not a variable. Use {author}, {app} or {version}.`,
    );
  }
};

const refuseName = (name: string): void => {
  if (name === "") throw new ReplyRefusal("name should not be empty");
  if (countChars(name) > REVIEW_REPLY_TEMPLATE_NAME_MAX) {
    throw new ReplyRefusal(
      `name must be shorter than or equal to ${REVIEW_REPLY_TEMPLATE_NAME_MAX} characters`,
    );
  }
};

export class ReplyTemplateShelf {
  private templates: ReviewReplyTemplate[];
  private created = 0;

  constructor(templates: readonly ReviewReplyTemplate[]) {
    this.templates = [...templates];
  }

  list(): ReviewReplyTemplateList {
    return { templates: [...this.templates].sort(byName) };
  }

  create(body: CreateReviewReplyTemplateRequest): ReviewReplyTemplate {
    const name = body.name.trim();
    const text = body.text.trim();
    refuseName(name);
    refuseText(text);
    if (this.templates.length >= REVIEW_REPLY_TEMPLATES_MAX) {
      throw new ReplyRefusal(
        `A workspace can have at most ${REVIEW_REPLY_TEMPLATES_MAX} reply templates`,
        403,
      );
    }
    this.refuseNameInUse(name);
    this.created += 1;
    const now = new Date().toISOString();
    const template: ReviewReplyTemplate = {
      id: `template-new-${this.created}`,
      name,
      text,
      store: body.store ?? null,
      createdAt: now,
      updatedAt: now,
    };
    this.templates.push(template);
    return template;
  }

  update(
    id: string,
    body: UpdateReviewReplyTemplateRequest,
  ): ReviewReplyTemplate {
    const current = this.find(id);
    const name = body.name?.trim() ?? current.name;
    const text = body.text?.trim() ?? current.text;
    refuseName(name);
    refuseText(text);
    this.refuseNameInUse(name, id);
    const next: ReviewReplyTemplate = {
      ...current,
      name,
      text,
      store: body.store === undefined ? current.store : body.store,
      updatedAt: new Date().toISOString(),
    };
    this.templates = this.templates.map((each) =>
      each.id === id ? next : each,
    );
    return next;
  }

  remove(id: string): void {
    this.find(id);
    this.templates = this.templates.filter((each) => each.id !== id);
  }

  private find(id: string): ReviewReplyTemplate {
    const template = this.templates.find((each) => each.id === id);
    if (!template) {
      throw new ReplyRefusal(`Reply template ${id} not found`, 404);
    }
    return template;
  }

  private refuseNameInUse(name: string, id?: string): void {
    if (this.templates.some((each) => each.name === name && each.id !== id)) {
      throw new ReplyRefusal("A template with that name already exists", 409);
    }
  }
}

const shelves = new Map<string, ReplyTemplateShelf>();

export function templateShelfOf(
  session: string,
  scenario: string | undefined,
): ReplyTemplateShelf {
  const shelf =
    shelves.get(session) ??
    new ReplyTemplateShelf(
      scenario === "empty" ? [] : [THANKS_TEMPLATE, BUG_TEMPLATE],
    );
  shelves.set(session, shelf);
  return shelf;
}
