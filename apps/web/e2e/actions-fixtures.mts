import type { ActionActivity, ActionItem } from "@asobeast/shared";
import { ACTION_ACTIVITY } from "./action-details.mts";
import { ACTIONS } from "./fixtures.mts";

export const CROWDED_COOKIE = "e2e_actions_crowded";

export const RTL_KEYWORD = "مؤقت التركيز";

const CROWDED_APPS = [
  ["app-1", "Focus Timer", "us"],
  ["app-gp", "Tomato Clock", "de"],
  ["app-2", "Habit Tracker", "us"],
  ["app-crowd-4", "Calm Notes", "fr"],
  ["app-crowd-5", "Zen Timer", "jp"],
  ["app-crowd-6", "Study Buddy", "br"],
  ["app-crowd-7", "Deep Work Log", "sa"],
] as const;

function fixtureAction(id: string): ActionItem {
  const action = ACTIONS.find((candidate) => candidate.id === id);
  if (!action) throw new Error(`The action fixture ${id} is missing`);
  return action;
}

const template = fixtureAction("act-prune");

const lint = fixtureAction("act-lint");

export const MARKET_LINT_ACTION: ActionItem = {
  ...structuredClone(lint),
  id: "act-crowd-lint-tr",
  impact: lint.impact - 20,
  scope: { ...lint.scope, country: "tr" },
};

export const CROWDED_ACTIONS: ActionItem[] = [
  ...CROWDED_APPS.map(([appId, appName, country], index): ActionItem => ({
    ...structuredClone(template),
    id: `act-crowd-${index + 1}`,
    impact: template.impact - index,
    scope: {
      ...template.scope,
      appId,
      appName,
      country,
      keywordText: index === 0 ? RTL_KEYWORD : `phrase ${index + 1}`,
    },
  })),
  MARKET_LINT_ACTION,
];

export const PLACED_COOKIE = "e2e_actions_placed";

const uncovered = fixtureAction("act-uncovered");

const playScope = {
  ...fixtureAction("act-reply").scope,
  keywordId: "kw-gp-placed",
};

function playKeywordAction(
  id: string,
  keywordText: string,
  advice: Pick<
    Extract<ActionItem["evidence"], { rule: "keyword.add_uncovered" }>,
    "placements" | "blockedBy"
  >,
): ActionItem {
  const evidence = uncovered.evidence;
  if (evidence?.rule !== "keyword.add_uncovered") {
    throw new Error("The uncovered keyword fixture has no evidence");
  }
  return {
    ...structuredClone(uncovered),
    id,
    scope: { ...playScope, keywordText },
    evidence: {
      ...structuredClone(evidence),
      indexedFields: ["title", "shortDescription", "description"],
      uncoveredFields: ["title", "shortDescription", "description"],
      keywordFieldCharsFree: null,
      ...advice,
    },
  };
}

export const PLACED_ACTIONS: ActionItem[] = [
  playKeywordAction("act-placed-description", "pomodoro timer", {
    placements: [
      {
        field: "description",
        words: "pomodoro timer",
        needs: 15,
        free: 2810,
        room: true,
      },
    ],
  }),
  playKeywordAction("act-placed-held", "best free timer", {
    blockedBy: ["policy-term"],
  }),
];

const ACTIVE_DAYS = 2;

export const SPARSE_ACTION_ACTIVITY: ActionActivity = {
  ...ACTION_ACTIVITY,
  days: ACTION_ACTIVITY.days.map((day, index, days) => ({
    date: day.date,
    opened: index >= days.length - ACTIVE_DAYS ? 1 : 0,
    reopened: 0,
    done: 0,
    dismissed: 0,
    resolved: 0,
    verified: 0,
  })),
  totals: {
    opened: ACTIVE_DAYS,
    reopened: 0,
    done: 0,
    dismissed: 0,
    resolved: 0,
    verified: 0,
  },
};
