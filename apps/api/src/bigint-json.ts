type JsonSerializableBigInt = { toJSON: () => number };

export function serializeBigIntAsNumber(): void {
  (BigInt.prototype as unknown as JsonSerializableBigInt).toJSON = function (
    this: bigint,
  ) {
    return Number(this);
  };
}
