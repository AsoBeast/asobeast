import {
  CHANGE_FIELD_LABELS,
  CHANGE_FIELDS,
  type ChangeField,
} from "@asobeast/shared";
import { formatList } from "./format";

export const changedFieldsLabel = (fields: readonly ChangeField[]) =>
  formatList(
    CHANGE_FIELDS.filter((field) => fields.includes(field)).map(
      (field) => CHANGE_FIELD_LABELS[field],
    ),
  );
