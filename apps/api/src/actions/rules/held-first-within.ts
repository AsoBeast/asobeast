import { actionFingerprint } from '../action-fingerprint';
import type { DetectedAction } from '../action-rule';

export function heldFirstWithin(
  ranked: readonly DetectedAction[],
  held: ReadonlySet<string>,
  cap: number,
): DetectedAction[] {
  const isHeld = (detection: DetectedAction) =>
    held.has(actionFingerprint(detection));
  return [
    ...ranked.filter(isHeld),
    ...ranked.filter((detection) => !isHeld(detection)),
  ].map((detection, index) =>
    index < cap ? detection : { ...detection, withheld: true as const },
  );
}
