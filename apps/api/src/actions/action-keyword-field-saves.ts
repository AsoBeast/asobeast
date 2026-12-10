import { PrismaService } from '../prisma/prisma.service';

export interface KeywordFieldSave {
  localization: string;
  savedAt: Date;
}

export async function loadKeywordFieldSaves(
  prisma: PrismaService,
  appIds: readonly string[],
  from: Date,
): Promise<Map<string, KeywordFieldSave[]>> {
  const rows = await prisma.keywordField.findMany({
    where: { appId: { in: [...appIds] }, updatedAt: { gte: from } },
    select: { appId: true, localization: true, updatedAt: true },
  });
  const byApp = new Map<string, KeywordFieldSave[]>();
  for (const row of rows) {
    byApp.set(row.appId, [
      ...(byApp.get(row.appId) ?? []),
      { localization: row.localization, savedAt: row.updatedAt },
    ]);
  }
  return byApp;
}
