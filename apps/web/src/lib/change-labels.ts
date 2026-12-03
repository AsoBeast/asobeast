import { CHANGE_FIELD_LABELS, type ChangeField } from "@asobeast/shared";

export const changedFieldsLabel = (fields: readonly ChangeField[]) =>
  fields.map((field) => CHANGE_FIELD_LABELS[field]).join(", ");
