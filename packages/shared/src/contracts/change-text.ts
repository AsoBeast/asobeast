import type { ChangeField } from './changes';

export const CHANGE_TEXT_FIELDS = [
  'summary',
  'description',
] as const satisfies readonly ChangeField[];
export type ChangeTextField = (typeof CHANGE_TEXT_FIELDS)[number];

export function isChangeTextField(value: string): value is ChangeTextField {
  return CHANGE_TEXT_FIELDS.some((field) => field === value);
}

export interface ChangeTextComparison {
  eventId: string;
  field: ChangeTextField;
  before: string | null;
  after: string;
}
