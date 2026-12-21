import type { Prisma } from '@prisma/client';
import type { WorkspaceReviewQuery } from '@asobeast/shared';

export type OwnAppsFilter = Pick<
  WorkspaceReviewQuery,
  'appId' | 'store' | 'folderId'
>;

export const ownAppsWhere = ({
  appId,
  store,
  folderId,
}: OwnAppsFilter): Prisma.AppWhereInput => ({
  isCompetitor: false,
  ...(appId?.length ? { id: { in: appId } } : {}),
  ...(store ? { store } : {}),
  ...(folderId ? { folderId } : {}),
});
