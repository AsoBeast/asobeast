import { ValidateBy } from 'class-validator';
import {
  countChars,
  REVIEW_REPLY_MAX_CHARS,
  unknownReplyVariables,
} from '@asobeast/shared';

const refusalOf = (value: unknown): string | null => {
  if (typeof value !== 'string') return 'text must be a string';
  if (countChars(value) > REVIEW_REPLY_MAX_CHARS) {
    return `A template can have at most ${REVIEW_REPLY_MAX_CHARS} characters`;
  }
  const [unknown] = unknownReplyVariables(value);
  return unknown === undefined
    ? null
    : `{${unknown}} is not a variable. Use {author}, {app} or {version}.`;
};

export const IsReplyTemplateText = (): PropertyDecorator =>
  ValidateBy({
    name: 'isReplyTemplateText',
    validator: {
      validate: (value: unknown) => refusalOf(value) === null,
      defaultMessage: (args) => refusalOf(args?.value) ?? '',
    },
  });
