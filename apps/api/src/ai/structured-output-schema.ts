import { z } from 'zod';

const INTEGER_BOUNDS = ['minimum', 'maximum'];

const strip = (node: unknown): unknown => {
  if (Array.isArray(node)) {
    return node.map(strip);
  }
  if (node === null || typeof node !== 'object') {
    return node;
  }
  const record = node as Record<string, unknown>;
  const isInteger = record.type === 'integer';
  return Object.fromEntries(
    Object.entries(record)
      .filter(
        ([key]) =>
          key !== '$schema' && !(isInteger && INTEGER_BOUNDS.includes(key)),
      )
      .map(([key, value]) => [key, strip(value)]),
  );
};

export const toStructuredOutputSchema = (
  schema: z.ZodType,
): Record<string, unknown> =>
  strip(z.toJSONSchema(schema, { target: 'draft-7' })) as Record<
    string,
    unknown
  >;
