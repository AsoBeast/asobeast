import { INDEX_DEPTH, RBO_PERSISTENCE } from './store-index-method';

const SIX_DECIMALS = 1e6;

export function topOf(list: readonly string[]): string[] {
  return [...new Set(list)].slice(0, INDEX_DEPTH);
}

function prefixOverlaps(
  shorter: readonly string[],
  longer: readonly string[],
): number[] {
  const seenShorter = new Set<string>();
  const seenLonger = new Set<string>();
  const overlaps = [0];
  let overlap = 0;
  for (let depth = 1; depth <= longer.length; depth += 1) {
    const fromShorter = shorter[depth - 1];
    if (fromShorter !== undefined) {
      if (seenLonger.has(fromShorter)) overlap += 1;
      seenShorter.add(fromShorter);
    }
    const fromLonger = longer[depth - 1];
    if (seenShorter.has(fromLonger)) overlap += 1;
    seenLonger.add(fromLonger);
    overlaps.push(overlap);
  }
  return overlaps;
}

function extrapolatedOverlap(
  shorter: readonly string[],
  longer: readonly string[],
): number {
  const p = RBO_PERSISTENCE;
  const s = shorter.length;
  const l = longer.length;
  const overlaps = prefixOverlaps(shorter, longer);
  let weighted = 0;
  for (let depth = 1; depth <= l; depth += 1) {
    weighted += (overlaps[depth] / depth) * p ** depth;
    if (depth > s) {
      weighted += ((overlaps[s] * (depth - s)) / (s * depth)) * p ** depth;
    }
  }
  const tail = ((overlaps[l] - overlaps[s]) / l + overlaps[s] / s) * p ** l;
  return ((1 - p) / p) * weighted + tail;
}

export function rankBiasedDistance(
  yesterday: readonly string[],
  today: readonly string[],
): number {
  const before = topOf(yesterday);
  const after = topOf(today);
  if (before.length === 0 || after.length === 0) {
    throw new RangeError('rank biased overlap needs two non empty lists');
  }
  const [shorter, longer] =
    before.length <= after.length ? [before, after] : [after, before];
  const distance = 1 - extrapolatedOverlap(shorter, longer);
  return (
    Math.round(Math.min(1, Math.max(0, distance)) * SIX_DECIMALS) / SIX_DECIMALS
  );
}
