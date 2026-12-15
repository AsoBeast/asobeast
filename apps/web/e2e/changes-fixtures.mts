import type { ChangeEventItem, ChangeTimeline } from "@asobeast/shared";
import { utcTimestampDaysAgo } from "./fixtures.mts";

export const CHANGES_STATE_COOKIE = "e2e_changes_state";

export const LONG_TITLE =
  "Focus Timer Pro: Pomodoro, Deep Work Sessions, Study Planner And Habit Streaks For Busy Teams";

export const RTL_SUBTITLE = "مؤقت التركيز للدراسة والعمل العميق";

let sequence = 0;

function change(
  daysAgo: number,
  fields: Partial<ChangeEventItem> &
    Pick<ChangeEventItem, "field" | "before" | "after">,
): ChangeEventItem {
  sequence += 1;
  return {
    id: `chg-state-${sequence}`,
    appId: "app-1",
    appName: "Focus Timer",
    isCompetitor: false,
    capturedAt: utcTimestampDaysAgo(daysAgo),
    ...fields,
  };
}

const rival = (
  name: string,
  appId: string,
): Pick<ChangeEventItem, "appId" | "appName" | "isCompetitor"> => ({
  appId,
  appName: name,
  isCompetitor: true,
});

const BUSY: ChangeTimeline = {
  events: [
    change(1, { field: "title", before: "Focus Timer", after: LONG_TITLE }),
    change(1, {
      field: "subtitle",
      before: "Stay on task",
      after: RTL_SUBTITLE,
    }),
    change(1, { field: "description", before: "1840", after: "2210" }),
    change(1, { field: "version", before: "2.5.0", after: "2.6.0" }),
    change(1, { field: "price", before: "0", after: "2.99", currency: "USD" }),
    change(1, { field: "icon", before: null, after: null }),
    change(1, {
      field: "whatsNew",
      before: "v2.5\n- Fixes",
      after: "v2.6\n- Widgets\n- Faster start",
    }),
    change(1, { field: "screenshots", before: "4", after: "6" }),
    change(1, {
      ...rival("Rival Focus", "comp-1"),
      field: "title",
      before: "Rival Focus",
      after: "Rival Focus: Pomodoro",
    }),
    change(1, {
      ...rival("Rival Focus", "comp-1"),
      field: "price",
      before: "4.99",
      after: "0",
      currency: "USD",
    }),
    change(1, {
      ...rival("Deep Work Clock", "comp-2"),
      field: "subtitle",
      before: "Timer",
      after: "Timer and planner",
    }),
    change(9, { field: "version", before: "2.4.0", after: "2.5.0" }),
    change(20, { field: "version", before: "2.3.0", after: "2.4.0" }),
    change(2, {
      ...rival("Deep Work Clock", "comp-2"),
      field: "version",
      before: "1.2",
      after: "1.3",
    }),
    change(9, {
      ...rival("Deep Work Clock", "comp-2"),
      field: "version",
      before: "1.1",
      after: "1.2",
    }),
    change(20, {
      ...rival("Deep Work Clock", "comp-2"),
      field: "version",
      before: "1.0",
      after: "1.1",
    }),
  ],
};

const COMPETITORS_ONLY: ChangeTimeline = {
  events: BUSY.events.filter((event) => event.isCompetitor),
};

const STORE: ChangeTimeline = {
  events: [
    change(1, {
      field: "inAppEvents",
      before: null,
      after: null,
      detail: {
        kind: "events",
        added: [
          {
            appEventId: "evt-1",
            title: "Winter Challenge",
            kind: "Challenge",
            badge: "Live now",
            startsAt: "2026-11-20T09:00:00Z",
            endsAt: "2026-12-05T21:00:00Z",
          },
        ],
        removed: [
          {
            appEventId: "evt-0",
            title: null,
            kind: "Competition",
            badge: null,
            startsAt: null,
            endsAt: "2026-11-01T21:00:00Z",
          },
        ],
      },
    }),
    change(2, {
      field: "featuring",
      before: null,
      after: null,
      detail: {
        kind: "featuring",
        added: [
          {
            storyId: "story-1",
            heading: "App of the day",
            title: "Calm your mind",
          },
        ],
        removed: [{ storyId: "story-0", heading: null, title: null }],
      },
    }),
    change(3, {
      field: "editorsChoice",
      before: null,
      after: null,
      detail: {
        kind: "editorsChoice",
        showsBadge: true,
        notes: "Chosen for its focus tools and gentle reminders.",
      },
    }),
    change(6, {
      field: "editorsChoice",
      before: null,
      after: null,
      detail: {
        kind: "editorsChoice",
        showsBadge: false,
        notes: null,
      },
    }),
  ],
};

const PLAY: ChangeTimeline = {
  events: [
    {
      id: "chg-play-1",
      appId: "app-gp",
      appName: "Word Garden",
      isCompetitor: false,
      field: "summary",
      before: "24",
      after: "38",
      capturedAt: utcTimestampDaysAgo(3),
    },
    {
      id: "chg-play-2",
      appId: "app-gp",
      appName: "Word Garden",
      isCompetitor: false,
      field: "description",
      before: "1200",
      after: "1480",
      capturedAt: utcTimestampDaysAgo(3),
    },
  ],
};

const RELEASES: ChangeTimeline = {
  events: [
    change(2, {
      ...rival("Deep Work Clock", "comp-2"),
      field: "version",
      before: "1.2",
      after: "1.3",
    }),
    change(3, { field: "screenshots", before: "4", after: "6" }),
    change(4, { field: "subtitle", before: "Timer", after: "Focus timer" }),
    change(5, { field: "version", before: "2.4.0", after: "2.5.0" }),
    change(5, { field: "title", before: "Focus", after: "Focus Timer" }),
    change(5, {
      ...rival("Deep Work Clock", "comp-2"),
      field: "version",
      before: "1.1",
      after: "1.2",
    }),
  ],
};

const CHANGES_PAGE_LIMIT = 200;

export const RIVAL_FLOOD_OWN_DAYS_AGO = 6;

const RIVAL_FLOOD: ChangeTimeline = {
  events: [
    ...Array.from({ length: CHANGES_PAGE_LIMIT }, (_, index) =>
      change(1, {
        ...rival("Rival Focus", "comp-1"),
        field: "description",
        before: String(1000 + index),
        after: String(1001 + index),
      }),
    ),
    change(RIVAL_FLOOD_OWN_DAYS_AGO, {
      field: "version",
      before: "2.4.0",
      after: "2.5.0",
    }),
  ],
};

const STATES: Record<string, ChangeTimeline> = {
  busy: BUSY,
  competitors: COMPETITORS_ONLY,
  rivalFlood: RIVAL_FLOOD,
  play: PLAY,
  releases: RELEASES,
  store: STORE,
};

export function filteredChanges(
  { events }: ChangeTimeline,
  query: URLSearchParams,
): ChangeTimeline {
  const owner = query.get("owner") ?? "all";
  const fields = query.get("fields")?.split(",") ?? [];
  return {
    events: events
      .filter(
        (event) =>
          (owner === "all" ||
            event.isCompetitor === (owner === "competitors")) &&
          (fields.length === 0 || fields.includes(event.field)),
      )
      .slice(0, CHANGES_PAGE_LIMIT),
  };
}

export const changesState = (
  state: string | undefined,
): ChangeTimeline | undefined => (state ? STATES[state] : undefined);
