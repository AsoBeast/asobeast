import { ValidateBy } from 'class-validator';
import { replyTemplateProblem } from '@asobeast/shared';

const refusalOf = (value: unknown): string | null =>
  typeof value === 'string'
    ? replyTemplateProblem(value)
    : 'text must be a string';

export const IsReplyTemplateText = (): PropertyDecorator =>
  ValidateBy({
    name: 'isReplyTemplateText',
    validator: {
      validate: (value: unknown) => refusalOf(value) === null,
      defaultMessage: (args) => refusalOf(args?.value) ?? '',
    },
  });
