import { IsISO8601, ValidateBy } from 'class-validator';

const readsAsDate = (value: unknown): boolean =>
  typeof value === 'string' && !Number.isNaN(Date.parse(value));

export function IsIsoDate(): PropertyDecorator {
  return (target, property) => {
    IsISO8601({ strict: true })(target, property);
    ValidateBy({
      name: 'readsAsDate',
      validator: {
        validate: readsAsDate,
        defaultMessage: (args) =>
          `${args?.property} must be a date such as 2026-10-01`,
      },
    })(target, property);
  };
}
