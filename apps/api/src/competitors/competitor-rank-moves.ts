import { GAP_TOP, SERP_DEPTH } from '@asobeast/shared';
import { inTier } from '../rankings/rank-milestones';
import { DepthCheck } from './competitor-recent-checks';
import { overtookOn } from './competitor-threats';

export const RANK_MOVE_EARLIER_CHECKS = 2;

export type TopTenKind = 'enteredTopTen' | 'leftTopTen';

export type RankMove =
  | { kind: 'overtook'; date: string; you: DepthCheck; rival: DepthCheck }
  | { kind: TopTenKind; date: string; from: DepthCheck; to: DepthCheck };

type Series = readonly DepthCheck[];

const inTopTen = (check: DepthCheck | undefined): boolean =>
  check !== undefined && inTier(check.position, SERP_DEPTH);

const outsideTopTen = (check: DepthCheck | undefined): boolean =>
  check !== undefined && !inTopTen(check);

function newestTopTenMove(
  rival: Series,
  since: string,
  kind: TopTenKind,
  movedAt: (index: number) => DepthCheck | null,
): RankMove | null {
  for (let index = 0; index < rival.length; index += 1) {
    const to = rival[index];
    if (to.date < since) return null;
    const from = movedAt(index);
    if (from !== null) return { kind, date: to.date, from, to };
  }
  return null;
}

export function enteredTopTenSince(
  rival: Series,
  since: string,
): RankMove | null {
  return newestTopTenMove(rival, since, 'enteredTopTen', (index) => {
    const [to, from, before] = rival.slice(index, index + 3);
    const entered =
      inTopTen(to) &&
      outsideTopTen(from) &&
      (before === undefined || outsideTopTen(before));
    return entered ? from : null;
  });
}

export function leftTopTenSince(rival: Series, since: string): RankMove | null {
  return newestTopTenMove(rival, since, 'leftTopTen', (index) => {
    const [to, confirming, from] = rival.slice(index, index + 3);
    const left =
      outsideTopTen(to) && outsideTopTen(confirming) && inTopTen(from);
    return left ? from : null;
  });
}

export function overtakeSince(
  you: Series,
  rival: Series,
  since: string,
): RankMove | null {
  const date = overtookOn(you, rival, since);
  if (date === null) return null;
  const index = you.findIndex((check) => check.date === date);
  const them = rival.find((check) => check.date === date);
  return inTier(you[index + 1].position, GAP_TOP) && them !== undefined
    ? { kind: 'overtook', date, you: you[index], rival: them }
    : null;
}

export function rankMoveSince(
  you: Series,
  rival: Series,
  since: string,
): RankMove | null {
  return [
    overtakeSince(you, rival, since),
    enteredTopTenSince(rival, since),
    leftTopTenSince(rival, since),
  ].reduce<RankMove | null>(
    (newest, move) =>
      move !== null && (newest === null || move.date > newest.date)
        ? move
        : newest,
    null,
  );
}
