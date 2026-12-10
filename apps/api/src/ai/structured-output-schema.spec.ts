import { z } from 'zod';
import { CREATIVE_OBSERVATIONS_JSON_SCHEMA } from '../audit/creative/creative-observations';
import { toStructuredOutputSchema } from './structured-output-schema';

const integerNodes = (node: unknown): Record<string, unknown>[] => {
  if (Array.isArray(node)) {
    return node.flatMap(integerNodes);
  }
  if (node === null || typeof node !== 'object') {
    return [];
  }
  const record = node as Record<string, unknown>;
  return [
    ...(record.type === 'integer' ? [record] : []),
    ...Object.values(record).flatMap(integerNodes),
  ];
};

describe('toStructuredOutputSchema', () => {
  it('drops the $schema keyword', () => {
    expect(toStructuredOutputSchema(z.object({}))).not.toHaveProperty(
      '$schema',
    );
  });

  it('removes bounds from nested integers', () => {
    const schema = toStructuredOutputSchema(
      z.object({ list: z.array(z.object({ n: z.number().int().nullable() })) }),
    );
    const nodes = integerNodes(schema);
    expect(nodes.length).toBe(1);
    for (const node of nodes) {
      expect(node).not.toHaveProperty('minimum');
      expect(node).not.toHaveProperty('maximum');
    }
  });

  it('keeps bounds on non-integer numbers', () => {
    const schema = toStructuredOutputSchema(
      z.object({ n: z.number().min(0).max(1) }),
    );
    expect(JSON.stringify(schema)).toContain('"maximum":1');
  });

  it('leaves no integer bounds in the creative observations schema', () => {
    const nodes = integerNodes(CREATIVE_OBSERVATIONS_JSON_SCHEMA);
    expect(nodes.length).toBe(2);
    for (const node of nodes) {
      expect(node).not.toHaveProperty('minimum');
      expect(node).not.toHaveProperty('maximum');
    }
  });
});
