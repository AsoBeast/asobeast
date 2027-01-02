import {
  PortfolioHistoryDays,
  PortfolioHistoryPoint,
  visibility,
  VisibilityKeyword,
} from '@asobeast/shared';
import { type ScoreHistory, trafficOn } from '../keywords/score-histories';
import type { DayChecks } from '../rankings/day-checks';
import { addDays, isSameDay, toDateKey } from './days';
import { bucketPositions, RankDistributionBands } from './rank-distribution';

export type Scores = ReadonlyMap<string, ScoreHistory>;

export interface ChartedList {
  appId: string;
  keywordIds: readonly string[];
  scores: Scores;
  from: Date;
  to: Date;
}

type Positions = readonly (number | null | undefined)[];

interface Moves {
  climbed: number;
  fell: number;
}

interface CheckedDay extends Moves {
  date: Date;
  positions: Positions;
  keywords: VisibilityKeyword[];
}

interface DayFigures {
  date: Date;
  point: PortfolioHistoryPoint;
  bands: RankDistributionBands;
}

const rankOf = (position: number | null): number =>
  position ?? Number.POSITIVE_INFINITY;

function movesSince(before: Positions, now: Positions): Moves {
  const moves: Moves = { climbed: 0, fell: 0 };
  now.forEach((position, index) => {
    const earlier = before[index];
    if (position === undefined || earlier === undefined) return;
    if (rankOf(position) < rankOf(earlier)) moves.climbed += 1;
    if (rankOf(position) > rankOf(earlier)) moves.fell += 1;
  });
  return moves;
}

function figuresOf(
  date: Date,
  keywords: VisibilityKeyword[],
  { climbed, fell }: Moves,
): DayFigures {
  const bands = bucketPositions(keywords.map(({ position }) => position));
  return {
    date,
    point: {
      date: toDateKey(date),
      visibility: visibility(keywords),
      top10: bands.rank1 + bands.rank2to3 + bands.rank4to10,
      climbed,
      fell,
    },
    bands,
  };
}

class ChartedApp {
  readonly points: PortfolioHistoryPoint[] = [];
  latest: CheckedDay | null = null;
  private readonly rows: ReadonlyMap<string, number>;
  private readonly scores: readonly (ScoreHistory | undefined)[];

  constructor(private readonly list: ChartedList) {
    this.rows = new Map(
      list.keywordIds.map((keywordId, row) => [keywordId, row]),
    );
    this.scores = list.keywordIds.map((keywordId) =>
      list.scores.get(keywordId),
    );
  }

  check(date: Date, checks: DayChecks): boolean {
    const positions = this.covers(date) ? this.positionsIn(checks) : null;
    if (!positions) return false;
    const before = this.latest?.positions ?? [];
    const carried = this.isMidRun(date) ? before : [];
    this.latest = {
      date,
      positions,
      keywords: this.scores.map((scores, row) => ({
        traffic: trafficOn(scores, date),
        position:
          (positions[row] === undefined ? carried[row] : positions[row]) ??
          null,
      })),
      ...movesSince(before, positions),
    };
    return true;
  }

  private covers(date: Date): boolean {
    return date >= this.list.from && date <= this.list.to;
  }

  private positionsIn({ keywordIds, positions }: DayChecks): Positions | null {
    const byRow = new Array<number | null | undefined>(this.rows.size).fill(
      undefined,
    );
    let checked = false;
    keywordIds.forEach((keywordId, index) => {
      const row = this.rows.get(keywordId);
      if (row === undefined) return;
      byRow[row] = positions[index];
      checked = true;
    });
    return checked ? byRow : null;
  }

  private isMidRun(date: Date): boolean {
    return (
      isSameDay(date, this.list.to) &&
      this.latest !== null &&
      isSameDay(this.latest.date, addDays(date, -1))
    );
  }
}

export class PortfolioCharts {
  private readonly apps: ReadonlyMap<string, ChartedApp>;
  private readonly figures: DayFigures[] = [];
  private readonly rangeStart: Date;
  private readonly previousStart: Date;

  constructor(
    lists: readonly ChartedList[],
    newest: Date,
    days: PortfolioHistoryDays,
  ) {
    this.apps = new Map(
      lists.map((list) => [list.appId, new ChartedApp(list)]),
    );
    this.rangeStart = addDays(newest, 1 - days);
    this.previousStart = addDays(newest, 1 - 2 * days);
  }

  add(checks: readonly DayChecks[]): void {
    const byDay = new Map<number, DayChecks[]>();
    for (const each of checks) {
      const day = each.date.getTime();
      byDay.set(day, [...(byDay.get(day) ?? []), each]);
    }
    for (const day of [...byDay.keys()].sort((a, b) => a - b)) {
      this.addDay(new Date(day), byDay.get(day) ?? []);
    }
  }

  private addDay(date: Date, checks: readonly DayChecks[]): void {
    const checked = checks.flatMap((each) => {
      const app = this.apps.get(each.appId);
      return app?.check(date, each) ? [app] : [];
    });
    if (checked.length === 0 || date < this.previousStart) return;
    this.figures.push(this.pooled(date));
    if (date < this.rangeStart) return;
    for (const { points, latest } of checked) {
      if (latest) points.push(figuresOf(date, latest.keywords, latest).point);
    }
  }

  get current(): readonly DayFigures[] {
    return this.figures.filter(({ date }) => date >= this.rangeStart);
  }

  get previous(): readonly DayFigures[] {
    return this.figures.filter(({ date }) => date < this.rangeStart);
  }

  pointsOf(appId: string): PortfolioHistoryPoint[] {
    return this.apps.get(appId)?.points ?? [];
  }

  private pooled(date: Date): DayFigures {
    const latest = [...this.apps.values()].flatMap((app) => app.latest ?? []);
    const today = latest.filter((day) => isSameDay(day.date, date));
    return figuresOf(
      date,
      latest.flatMap(({ keywords }) => keywords),
      {
        climbed: today.reduce((total, { climbed }) => total + climbed, 0),
        fell: today.reduce((total, { fell }) => total + fell, 0),
      },
    );
  }
}
