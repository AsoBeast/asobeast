export const dayOf = (value: string | undefined): Date | undefined =>
  value === undefined ? undefined : new Date(value);
