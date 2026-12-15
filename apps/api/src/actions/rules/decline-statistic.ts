const meanOf = (values: readonly number[]): number =>
  values.reduce((sum, value) => sum + value, 0) / values.length;

const sampleVariance = (values: readonly number[]): number => {
  const mean = meanOf(values);
  return (
    values.reduce((sum, value) => sum + (value - mean) ** 2, 0) /
    (values.length - 1)
  );
};

export function declineStatistic(
  before: readonly number[],
  after: readonly number[],
): number {
  const drop = meanOf(before) - meanOf(after);
  const error = Math.sqrt(
    sampleVariance(before) / before.length +
      sampleVariance(after) / after.length,
  );
  if (error > 0) return drop / error;
  return drop === 0 ? 0 : Math.sign(drop) * Number.POSITIVE_INFINITY;
}
