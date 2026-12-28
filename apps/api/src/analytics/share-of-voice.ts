import {
  ShareOfVoice,
  ShareOfVoicePoint,
  ShareOfVoiceReason,
} from '@asobeast/shared';
import {
  addDays,
  capturedOn,
  Ranking,
  toDateKey,
  TrackedRow,
  visibilityAt,
  visibilityPoints,
} from './analytics.support';

export const SHARE_DELTA_DAYS = 7;

export interface VoiceShare {
  share: number | null;
  counted: number;
  reason?: ShareOfVoiceReason;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

export type RivalVoice = ReadonlyMap<string, number>;

export function rivalVoice(
  rows: readonly TrackedRow[],
  rankings: ReadonlyMap<string, Ranking[]>,
): RivalVoice {
  const rivalRows = rows.map((row) => ({
    ...row,
    keyword: { ...row.keyword, rankings: rankings.get(row.keywordId) ?? [] },
  }));
  return new Map(
    visibilityPoints(rivalRows, null).map((point) => [
      point.date,
      point.visibility,
    ]),
  );
}

function shareOf(
  you: number,
  rivals: readonly RivalVoice[],
  day: string,
): VoiceShare {
  const checked = rivals.flatMap((rival) => rival.get(day) ?? []);
  if (checked.length === 0) {
    return { share: null, counted: 0, reason: 'notChecked' };
  }
  const total = checked.reduce((sum, voice) => sum + voice, you);
  const counted = checked.length;
  return total === 0
    ? { share: null, counted, reason: 'nobodyRanks' }
    : { share: round1((you / total) * 100), counted };
}

export function shareAt(
  rows: readonly TrackedRow[],
  rivals: readonly RivalVoice[],
  date: Date,
): VoiceShare {
  if (rivals.length === 0) {
    return { share: null, counted: 0, reason: 'noCompetitors' };
  }
  if (rows.length === 0) {
    return { share: null, counted: 0, reason: 'nobodyRanks' };
  }
  return shareOf(visibilityAt([...rows], date), rivals, toDateKey(date));
}

export function shareOfVoiceSummary(
  rows: readonly TrackedRow[],
  rivals: readonly RivalVoice[],
  referenceDate: Date | null,
): ShareOfVoice {
  if (referenceDate === null) {
    return {
      current: null,
      delta7d: null,
      competitors: 0,
      reason: rivals.length === 0 ? 'noCompetitors' : 'notChecked',
    };
  }
  const now = shareAt(rows, rivals, referenceDate);
  const pastDate = addDays(referenceDate, -SHARE_DELTA_DAYS);
  const past = capturedOn([...rows], pastDate)
    ? shareAt(rows, rivals, pastDate).share
    : null;
  return {
    current: now.share,
    delta7d:
      now.share !== null && past !== null ? round1(now.share - past) : null,
    competitors: now.counted,
    ...(now.share === null && now.reason ? { reason: now.reason } : {}),
  };
}

export function shareOfVoicePoints(
  rows: readonly TrackedRow[],
  rivals: readonly RivalVoice[],
): ShareOfVoicePoint[] {
  return visibilityPoints([...rows], null).flatMap(({ date, visibility }) => {
    const { share, counted } = shareOf(visibility, rivals, date);
    return share === null ? [] : [{ date, share, competitors: counted }];
  });
}
