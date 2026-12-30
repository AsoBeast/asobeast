import { Injectable } from '@nestjs/common';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { KeywordLoadGate } from './keyword-load.gate';
import type { EndLoad } from './load-lane';

const NEVER_LEAVES = new AbortController().signal;

@Injectable()
export class KeywordTurns {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspace: WorkspaceContext,
    private readonly gate: KeywordLoadGate,
  ) {}

  async take(
    appId: string | undefined,
    left: AbortSignal = NEVER_LEAVES,
  ): Promise<EndLoad> {
    const keywords = await this.prisma.trackedKeyword.count({
      where: { appId },
    });
    const workspaceId = this.workspace.require('a keyword load');
    return this.gate.enter({ workspaceId, keywords }, left);
  }

  async during<T>(appId: string, load: () => Promise<T>): Promise<T> {
    const end = await this.take(appId);
    try {
      return await load();
    } finally {
      end();
    }
  }
}
