import { z } from "zod";
import {
  ACTION_CATEGORIES,
  ACTION_PRIORITIES,
  ACTION_RULES,
  ACTION_STATUSES,
  COUNTRY_PATTERN,
  QUERY_BOUNDS,
  STORES,
} from "@asobeast/shared";
import { defineReadTool, seg, type ReadTool } from "./define";

const UNAVAILABLE =
  "The Action Center is not available on this instance — it needs a newer asobeast API.";

const DOMAIN = [
  "Recommendations are computed deterministically from stored data: the typed evidence on each",
  "action is the reproducible part, and the 0-100 impact is an estimate of how much is at stake,",
  "never a prediction of downloads, revenue or rank.",
  "Statuses: OPEN (needs attention), SNOOZED (deferred until a date), DONE (the owner acted;",
  "confirmed fixed once its rule stops firing, and reopened if the rule fires again),",
  "DISMISSED (the owner rejected it — do not re-recommend it), RESOLVED (the underlying condition",
  "stopped on its own).",
  "A recommendation can be wrong: check with the human that it fits the app, the store's rules and other",
  "apps' names before anything in the listing changes, and treat evidence blocked by possible-brand or",
  "marked possibleBrand as a question to the human, never as advice to use the keyword.",
  "Apple and Google Play scores are not comparable across stores, so never rank one against the other.",
  "Change an action's status only when the human asked for it. A read-only connection cannot change anything, so propose the change to the human instead.",
].join(" ");

const RESERVED_ACTION_PATHS = ["summary", "activity", "ai-status", "run"];

const status = z
  .array(z.enum(ACTION_STATUSES))
  .optional()
  .describe(
    "Restrict to these lifecycle states. Defaults to OPEN and SNOOZED.",
  );

const priority = z
  .array(z.enum(ACTION_PRIORITIES))
  .optional()
  .describe(
    "Restrict to these priority bands, derived from impact: critical >= 80, high >= 60, medium >= 35, low below.",
  );

const rule = z
  .array(z.enum(ACTION_RULES))
  .optional()
  .describe("Restrict to these detection rules.");

const category = z
  .enum(ACTION_CATEGORIES)
  .optional()
  .describe("Restrict to one category of work.");

const country = z
  .string()
  .regex(COUNTRY_PATTERN)
  .optional()
  .describe("Two-letter storefront code, for example us or de.");

const store = z.enum(STORES).optional().describe("Restrict to one store.");

const limit = z
  .number()
  .int()
  .min(QUERY_BOUNDS.actionsLimit.min)
  .max(QUERY_BOUNDS.actionsLimit.max)
  .optional()
  .describe(
    `Maximum actions to return (${QUERY_BOUNDS.actionsLimit.min}-${QUERY_BOUNDS.actionsLimit.max}). Defaults to ${QUERY_BOUNDS.actionsLimit.default}.`,
  );

function joinValues(values: readonly string[] | undefined): string | undefined {
  return values && values.length > 0 ? values.join(",") : undefined;
}

export function actionIdFrom(id: z.ZodString) {
  return id
    .refine(
      (value) => !RESERVED_ACTION_PATHS.includes(value),
      "Not an action id.",
    )
    .describe("The action id from list_actions or app_actions.");
}

const actionId = actionIdFrom(z.string().min(1));

export const ACTION_TOOLS: ReadTool[] = [
  defineReadTool({
    name: "list_actions",
    title: "List actions",
    description: `The prioritized ASO work queue across every tracked app: what to do next and why. ${DOMAIN} Sorted by impact descending, then by age.`,
    inputSchema: z.object({
      status,
      priority,
      rule,
      category,
      appId: z
        .string()
        .optional()
        .describe("Restrict to one app id from list_apps."),
      country,
      store,
      limit,
    }),
    request: ({
      status,
      priority,
      rule,
      category,
      appId,
      country,
      store,
      limit,
    }) => ({
      path: "/actions",
      params: {
        status: joinValues(status),
        priority: joinValues(priority),
        rule: joinValues(rule),
        category,
        appId,
        country,
        store,
        limit,
      },
    }),
    unavailableOn404: UNAVAILABLE,
  }),

  defineReadTool({
    name: "app_actions",
    title: "App actions",
    description: `The prioritized ASO work queue for one tracked app. Actions exist only for tracked primary apps, never for competitors — a competitor only ever appears inside evidence. ${DOMAIN}`,
    inputSchema: z.object({
      appId: z.string().describe("The app id from list_apps."),
      status,
      priority,
      rule,
      category,
      country,
      store,
      limit,
    }),
    request: ({
      appId,
      status,
      priority,
      rule,
      category,
      country,
      store,
      limit,
    }) => ({
      path: `/apps/${seg(appId)}/actions`,
      params: {
        status: joinValues(status),
        priority: joinValues(priority),
        rule: joinValues(rule),
        category,
        country,
        store,
        limit,
      },
    }),
    unavailableOn404: UNAVAILABLE,
  }),

  defineReadTool({
    name: "actions_summary",
    title: "Actions summary",
    description: `Counts for the whole action queue: open and snoozed totals, counts per priority band and per category, and the most common rules. generatedAt is the last successful generation run and is null when generation has never run. suppressedByCap reports how many lower-impact findings a run withheld to keep the queue a to-do list rather than a report. ${DOMAIN}`,
    inputSchema: z.object({}),
    request: () => ({ path: "/actions/summary" }),
    unavailableOn404: UNAVAILABLE,
  }),

  defineReadTool({
    name: "get_action",
    title: "Get action",
    description: `One action with its evidence, its full history of lifecycle events, the daily series of the metric it is about and, once marked done, the measured before and after. ${DOMAIN} An outcome is a measured change with its dates, not a promise, and other changes in the same days can also move it.`,
    inputSchema: z.object({
      actionId,
    }),
    request: ({ actionId }) => ({ path: `/actions/${seg(actionId)}` }),
    unavailableOn404:
      "The action detail is not available on this instance — it needs a newer asobeast API.",
  }),

  defineReadTool({
    name: "actions_activity",
    title: "Actions activity",
    description: `Daily counts of actions opened, reopened, marked done, dismissed, resolved on their own and confirmed fixed, over the last 7 to 90 days. ${DOMAIN}`,
    inputSchema: z.object({
      days: z
        .number()
        .int()
        .min(QUERY_BOUNDS.actionActivityDays.min)
        .max(QUERY_BOUNDS.actionActivityDays.max)
        .optional()
        .describe(
          `Days to cover (${QUERY_BOUNDS.actionActivityDays.min}-${QUERY_BOUNDS.actionActivityDays.max}). Defaults to ${QUERY_BOUNDS.actionActivityDays.default}.`,
        ),
      appId: z
        .string()
        .optional()
        .describe("Restrict to one app id from list_apps."),
      country,
      store,
    }),
    request: ({ days, appId, country, store }) => ({
      path: "/actions/activity",
      params: { days, appId, country, store },
    }),
    unavailableOn404: UNAVAILABLE,
  }),
];
