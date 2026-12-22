export function withRankingHistories<Row extends { keyword: object }>(
  _client: unknown,
  _appId: string,
  rows: readonly Row[],
): Promise<Array<Row & { keyword: Row['keyword'] & { rankings: unknown[] } }>> {
  return Promise.resolve(
    rows.map((row) => ({ ...row, keyword: { rankings: [], ...row.keyword } })),
  );
}
