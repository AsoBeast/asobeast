import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  CHANGE_TEXT_FIELDS,
  ChangeTextComparison,
  isChangeTextField,
} from './change-text';
import {
  CHANGE_FIELDS,
  type ChangeEventItem,
  type ChangeField,
} from './changes';

describe('CHANGE_TEXT_FIELDS', () => {
  it('names the two long texts a change event stores by length', () => {
    expect([...CHANGE_TEXT_FIELDS]).toEqual(['summary', 'description']);
  });

  it('names change fields the contract knows', () => {
    const known: readonly ChangeField[] = CHANGE_FIELDS;
    expect(CHANGE_TEXT_FIELDS.every((field) => known.includes(field))).toBe(
      true,
    );
  });
});

describe('isChangeTextField', () => {
  it('accepts only the long texts of the contract', () => {
    expect(CHANGE_TEXT_FIELDS.every((field) => isChangeTextField(field))).toBe(
      true,
    );
    expect(isChangeTextField('title')).toBe(false);
    expect(isChangeTextField('screenshots')).toBe(false);
    expect(isChangeTextField('')).toBe(false);
  });
});

describe('ChangeTextComparison', () => {
  it('keeps the whole text and lets the earlier one be missing', () => {
    expectTypeOf<ChangeTextComparison>().toEqualTypeOf<{
      eventId: string;
      field: 'summary' | 'description';
      before: string | null;
      after: string;
    }>();
  });

  it('is offered by a change event through an optional marker', () => {
    expectTypeOf<ChangeEventItem['storedText']>().toEqualTypeOf<
      'after' | 'both' | undefined
    >();
  });
});
