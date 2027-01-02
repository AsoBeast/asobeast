import { runDetectors, runDetectorsInTurns } from './detections';
import { ruleSampleContext } from './rules/rule-context.fixture';

const NOW = new Date('2026-07-30T03:00:00.000Z');

const failOnRuleError = (rule: string, error: unknown): never => {
  throw new Error(`rule ${rule} failed`, { cause: error });
};

describe('runDetectorsInTurns with the real rules', () => {
  it('finds the same in turns', async () => {
    const atOnce = runDetectors(ruleSampleContext(), NOW, failOnRuleError);
    const inTurns = await runDetectorsInTurns(
      ruleSampleContext(),
      NOW,
      failOnRuleError,
    );

    expect(atOnce.detections.length).toBeGreaterThan(0);
    expect(inTurns.detections).toEqual(atOnce.detections);
    expect(inTurns.evaluated).toEqual(atOnce.evaluated);
  });
});
