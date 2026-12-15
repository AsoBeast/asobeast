import { ACTION_RULES } from '@asobeast/shared';
import { parseActionEvidence } from '../../../src/actions/actions.mapper';
import { actionEvidence } from './action-evidence';

describe('actionEvidence', () => {
  it.each([...ACTION_RULES])('reads back whole for %s', (rule) => {
    expect(parseActionEvidence(rule, actionEvidence(rule))).not.toBeNull();
  });
});
