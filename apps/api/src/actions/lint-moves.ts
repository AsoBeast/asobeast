import type { ActionContext } from './action-context';
import { cannotJudge } from './action-scope';
import {
  ExistingRow,
  ScoredDetection,
  WAITING_STATUSES,
} from './action-writes';
import { lintProblemOf } from './rules/metadata-fix-lint';

const lintKey = (appId: string, problem: string): string =>
  `${appId}~${problem}`;

export const reportedLintProblems = (
  kept: readonly ScoredDetection[],
): ReadonlySet<string> =>
  new Set(
    kept.flatMap((detection) => {
      const problem = lintProblemOf(detection.evidence);
      return problem === null ? [] : [lintKey(detection.appId, problem)];
    }),
  );

const lintMoved = (row: ExistingRow, reported: ReadonlySet<string>): boolean =>
  WAITING_STATUSES.has(row.status) &&
  row.lintProblem !== null &&
  reported.has(lintKey(row.appId, row.lintProblem));

export const waitsUnjudged = (
  context: ActionContext,
  row: ExistingRow,
  now: Date,
  reported: ReadonlySet<string>,
): boolean => cannotJudge(context, row, now) && !lintMoved(row, reported);
