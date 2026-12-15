export const WILSON_Z_95 = 1.96;

export function wilsonUpperBound(
  successes: number,
  trials: number,
  z = WILSON_Z_95,
): number {
  if (trials <= 0) return 1;
  const rate = Math.min(1, successes / trials);
  const zz = z * z;
  const centre = rate + zz / (2 * trials);
  const margin =
    z * Math.sqrt((rate * (1 - rate)) / trials + zz / (4 * trials * trials));
  return Math.min(1, Math.max(0, (centre + margin) / (1 + zz / trials)));
}
