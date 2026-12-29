import type { RankInvestigateUnexplainedDropEvidence } from '@asobeast/shared';
import type { ActionAnchor } from '../action-anchors';
import type { ActionContextApp } from '../action-context';
import { actionFingerprint } from '../action-fingerprint';
import { heldKeywords } from './held-keywords';
import { detectRankInvestigateUnexplainedDrop } from './rank-investigate-unexplained-drop';
import {
  actionContext,
  contextApp,
  rankedSeries,
} from './rule-context.fixture';

const FALL_DAY = Date.UTC(2026, 6, 1);
const HISTORY_DAYS = 34;
const KEYWORDS = Array.from({ length: 10 }, (_, index) => `kw_${index + 1}`);
const FALLEN = KEYWORDS.slice(0, 4);

const SUBJECT = {
  rule: 'rank.investigate_unexplained_drop' as const,
  appId: 'app_1',
  store: 'APP_STORE' as const,
  country: 'us',
  keywordId: null,
  discriminator: null,
};

type PositionOn = (
  dropDay: number,
  keywordId: string,
) => number | null | undefined;

const dateOf = (dropDay: number): string =>
  new Date(FALL_DAY + (dropDay - 1) * 86_400_000).toISOString().slice(0, 10);

const fellFor =
  (days: number, fallen: readonly string[] = FALLEN, to = 20): PositionOn =>
  (dropDay, keywordId) =>
    dropDay >= 1 && dropDay <= days && fallen.includes(keywordId) ? to : 7;

interface Scenario {
  positionOn: PositionOn;
  runs: readonly number[];
  keywords?: readonly string[];
  onDay?: (app: ActionContextApp, dropDay: number) => ActionContextApp;
}

interface Run {
  state: 'live' | 'held' | 'silent';
  fell: number | null;
  since: string | undefined;
  holds: string[];
}

const appOn = (
  { positionOn, keywords = KEYWORDS, onDay = (app) => app }: Scenario,
  dropDay: number,
  anchor: ActionAnchor | null,
): ActionContextApp =>
  onDay(
    contextApp({
      ...rankedSeries(
        'us',
        Object.fromEntries(
          keywords.map((keywordId) => [
            keywordId,
            Array.from({ length: HISTORY_DAYS + 1 }, (_, index) =>
              positionOn(dropDay - HISTORY_DAYS + index, keywordId),
            ),
          ]),
        ),
        dateOf(dropDay - HISTORY_DAYS),
      ),
      anchors:
        anchor === null
          ? new Map()
          : new Map([[actionFingerprint(SUBJECT), anchor]]),
    }),
    dropDay,
  );

function follow(scenario: Scenario): Run[] {
  let anchor: ActionAnchor | null = null;
  let missed = false;
  return scenario.runs.map((dropDay) => {
    const now = new Date(`${dateOf(dropDay)}T03:00:00.000Z`);
    const context = actionContext([appOn(scenario, dropDay, anchor)]);
    const [detection] = detectRankInvestigateUnexplainedDrop(context, now);
    const holds = [...heldKeywords(context, now).keys()].map(
      (key) => key.split(':')[2],
    );
    if (detection === undefined) {
      if (missed) anchor = null;
      missed = true;
      return { state: 'silent', fell: null, since: undefined, holds };
    }
    missed = false;
    const evidence =
      detection.evidence as RankInvestigateUnexplainedDropEvidence;
    if (!detection.withheld) {
      anchor = { since: evidence.since ?? dateOf(dropDay), evidence };
    }
    return {
      state: detection.withheld ? 'held' : 'live',
      fell: evidence.droppedKeywords.length,
      since: evidence.since,
      holds,
    };
  });
}

const daysFrom = (first: number, last: number): number[] =>
  Array.from({ length: last - first + 1 }, (_, index) => first + index);

describe('an unexplained drop that lasts', () => {
  it('names the fallen keywords of a large drop after the first week', () => {
    const runs = follow({
      positionOn: fellFor(60, KEYWORDS.slice(0, 6), 60),
      runs: daysFrom(2, 28),
    });

    expect(runs.map(({ state, fell }) => [state, fell])).toEqual(
      daysFrom(2, 28).map(() => ['live', 6]),
    );
    expect(runs.at(-1)?.holds).toEqual(KEYWORDS.slice(0, 6));
  });
});
