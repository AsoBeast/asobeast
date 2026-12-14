import { serializeBigIntAsNumber } from './bigint-json';

describe('serializeBigIntAsNumber', () => {
  it('writes a bigint into JSON as a number', () => {
    serializeBigIntAsNumber();
    expect(JSON.stringify({ installs: 5000n })).toBe('{"installs":5000}');
  });
});
