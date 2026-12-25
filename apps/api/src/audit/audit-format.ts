const COUNT_FORMAT = new Intl.NumberFormat('en-US', {
  maximumFractionDigits: 1,
});

export const formatCount = (value: number): string =>
  COUNT_FORMAT.format(value);

export const formatStars = (value: number): string => value.toFixed(2);

export const counted = (count: number, singular: string): string =>
  `${formatCount(count)} ${singular}${count === 1 ? '' : 's'}`;

export const daysAgo = (days: number): string =>
  days === 0 ? 'today' : `${counted(days, 'day')} ago`;
