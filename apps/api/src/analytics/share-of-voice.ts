import {
  ShareOfVoice,
  ShareOfVoicePoint,
  ShareOfVoiceReason,
  visibility,
  VisibilityKeyword,
} from '@asobeast/shared';
import type { DayChecks } from '../rankings/day-checks';
import {
  addDays,
  capturedOn,
  toDateKey,
  TrackedRow,
  visibilityAt,
} from './analytics.support';
import { keywordOn } from './baseline';

export const SHARE_DELTA_DAYS = 7;

export interface VoiceShare {
  share: number | null;
  counted: number;
  reason?: ShareOfVoiceReason;
}

const round1 = (value: number): number => Math.round(value * 10) / 10;

export type DailyVoice = ReadonlyMap<string, number>;

export interface DayVoice {
  appId: string;
  day: string;
  voice: number;
}

interface CheckedKeyword extends VisibilityKeyword {
  checked: boolean;
}

function placeChecks(
  keywordOf: ReadonlyMap<string, CheckedKeyword>,
  { keywordIds, positions }: DayChecks,
): void {
  for (const keyword of keywordOf.values()) {
    keyword.position = null;
    keyword.checked = false;
  }
  keywordIds.forEach((keywordId, index) => {
    const keyword = keywordOf.get(keywordId);
    if (!keyword) return;
    keyword.position = positions[index];
    keyword.checked = true;
  });
}

function voicesOn(
  lists: readonly (readonly TrackedRow[])[],
  date: Date,
  checks: readonly DayChecks[],
): DayVoice[][] {
  const [everyKeyword] = lists;
  const keywordOf = new Map(
    everyKeyword.map((row): [string, CheckedKeyword] => [
      row.keywordId,
      { ...keywordOn(row, null, date), checked: false },
    ]),
  );
  const keywords = lists.map((rows) =>
    rows.flatMap((row) => keywordOf.get(row.keywordId) ?? []),
  );
  const voices = lists.map((): DayVoice[] => []);
  const day = toDateKey(date);
  for (const check of checks) {
    placeChecks(keywordOf, check);
    keywords.forEach((list, index) => {
      if (!list.some(({ checked }) => checked)) return;
      voices[index].push({ appId: check.appId, day, voice: visibility(list) });
    });
  }
  return voices;
}

export function dayVoices(
  lists: readonly (readonly TrackedRow[])[],
  checks: readonly DayChecks[],
): DayVoice[][] {
  const days = [...new Set(checks.map(({ date }) => date.getTime()))].sort(
    (a, b) => a - b,
  );
  const parts = days.map((day) =>
    voicesOn(
      lists,
      new Date(day),
      checks.filter(({ date }) => date.getTime() === day),
    ),
  );
  return lists.map((_, index) => parts.flatMap((part) => part[index]));
}

export const dailyVoices = (
  appIds: readonly string[],
  voices: readonly DayVoice[],
): DailyVoice[] =>
  appIds.map(
    (wanted) =>
      new Map(
        voices
          .filter(({ appId }) => appId === wanted)
          .map(({ day, voice }) => [day, voice]),
      ),
  );

function shareOf(
  you: number,
  rivals: readonly DailyVoice[],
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
  rivals: readonly DailyVoice[],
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
  rivals: readonly DailyVoice[],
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
  you: DailyVoice,
  rivals: readonly DailyVoice[],
): ShareOfVoicePoint[] {
  return [...you].flatMap(([date, voice]) => {
    const { share, counted } = shareOf(voice, rivals, date);
    return share === null ? [] : [{ date, share, competitors: counted }];
  });
}
