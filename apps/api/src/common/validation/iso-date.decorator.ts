import { IsISO8601, ValidateBy } from 'class-validator';

const CALENDAR_DATE = /^\d{4}-\d{2}(?:-\d{2})?(?:[T ]|$)/;

const isCalendarDate = (value: unknown): boolean =>
  typeof value === 'string' && CALENDAR_DATE.test(value);

export function IsIsoDate(): PropertyDecorator {
  return (target, property) => {
    IsISO8601({ strict: true })(target, property);
    ValidateBy({
      name: 'isCalendarDate',
      validator: {
        validate: isCalendarDate,
        defaultMessage: (args) =>
          `${args?.property} must be a date such as 2026-10-01`,
      },
    })(target, property);
  };
}
