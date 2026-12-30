import { isValidTimeZone, type ClockFormat } from './time-zone';

const MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

interface UtcDay {
  year: number;
  month: number;
  day: number;
}

const UTC_PATTERN =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?Z)?$/;

interface UtcValue {
  date: UtcDay;
  instant: Date | null;
}

function utcValue(value: string): UtcValue | null {
  const match = UTC_PATTERN.exec(value);
  if (!match) return null;
  const parts = match.slice(1, 7).map((part) => Number(part ?? 0));
  const [year, month, day, hour, minute, second] = parts;
  const instant = new Date(
    Date.UTC(year, month - 1, day, hour, minute, second),
  );
  const roundTrip = [
    instant.getUTCMonth() + 1,
    instant.getUTCDate(),
    instant.getUTCHours(),
    instant.getUTCMinutes(),
    instant.getUTCSeconds(),
  ];
  if (roundTrip.some((part, index) => part !== parts[index + 1])) return null;
  return {
    date: { year, month, day },
    instant: match[4] === undefined ? null : instant,
  };
}

const monthOf = (date: UtcDay): string => MONTHS[date.month - 1];

const dayMonth = (date: UtcDay): string => `${date.day} ${monthOf(date)}`;

const fullDate = (date: UtcDay): string => `${dayMonth(date)} ${date.year}`;

export function formatUtcDate(value: string): string {
  const parsed = utcValue(value);
  return parsed ? fullDate(parsed.date) : value;
}

export function formatUtcDateRange(from: string, to: string): string {
  const start = utcValue(from)?.date;
  const end = utcValue(to)?.date;
  if (!start || !end) return `${from} to ${to}`;
  if (start.year !== end.year) return `${fullDate(start)} to ${fullDate(end)}`;
  if (start.month !== end.month) {
    return `${dayMonth(start)} to ${fullDate(end)}`;
  }
  if (start.day === end.day) return fullDate(end);
  return `${start.day} to ${end.day} ${monthOf(end)} ${end.year}`;
}

const twoDigits = (value: number): string => String(value).padStart(2, '0');

export function formatWallClock(wall: Date, clock: ClockFormat): string {
  const hours = wall.getUTCHours();
  const minutes = twoDigits(wall.getUTCMinutes());
  if (clock === '24h') return `${twoDigits(hours)}:${minutes}`;
  return `${hours % 12 || 12}:${minutes} ${hours < 12 ? 'AM' : 'PM'}`;
}

export function utcOffsetLabel(minutes: number): string {
  if (minutes === 0) return 'UTC';
  const size = Math.abs(minutes);
  const rest = size % 60;
  const hours = Math.floor(size / 60);
  return `UTC${minutes < 0 ? '-' : '+'}${hours}${rest ? `:${twoDigits(rest)}` : ''}`;
}

const MINUTE_MS = 60_000;

function wallClockIn(instant: Date, zone: string): Date {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: zone,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((each) => each.type === type)?.value);
  return new Date(
    Date.UTC(
      part('year'),
      part('month') - 1,
      part('day'),
      part('hour'),
      part('minute'),
      part('second'),
    ),
  );
}

export function formatInstantIn(
  iso: string,
  zone: string,
  clock: ClockFormat,
): string {
  const instant = utcValue(iso)?.instant;
  if (!instant) return iso;
  const wall = wallClockIn(instant, isValidTimeZone(zone) ? zone : 'UTC');
  const offset = Math.round((wall.getTime() - instant.getTime()) / MINUTE_MS);
  const date = {
    year: wall.getUTCFullYear(),
    month: wall.getUTCMonth() + 1,
    day: wall.getUTCDate(),
  };
  return `${fullDate(date)}, ${formatWallClock(wall, clock)} ${utcOffsetLabel(offset)}`;
}

export function formatUtcInstant(iso: string): string {
  return formatInstantIn(iso, 'UTC', '24h');
}
