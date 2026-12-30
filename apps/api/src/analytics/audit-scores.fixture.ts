export interface StoredAuditScore {
  date: string;
  overall: number | null;
  rubricVersion?: string;
}

interface AuditScoreQuery {
  where: { date: { gte?: Date; lte: Date } };
  orderBy: { date: 'asc' | 'desc' };
}

const instant = (day: string) => new Date(`${day}T00:00:00.000Z`);

export function auditScoresOf(stored: () => readonly StoredAuditScore[]) {
  const matching = ({ where, orderBy }: AuditScoreQuery) => {
    const { gte, lte } = where.date;
    const direction = orderBy.date === 'asc' ? 1 : -1;
    return stored()
      .map(({ date, overall, rubricVersion = 'v4' }) => ({
        date: instant(date),
        overall,
        rubricVersion,
      }))
      .filter(({ date }) => date <= lte && (gte === undefined || date >= gte))
      .sort((a, b) => direction * (a.date.getTime() - b.date.getTime()));
  };
  return {
    findFirst: (query: AuditScoreQuery) =>
      Promise.resolve(matching(query)[0] ?? null),
    findMany: (query: AuditScoreQuery) => Promise.resolve(matching(query)),
  };
}
