import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { SharedWork } from '../common/async/shared-work';
import { PrismaService } from '../prisma/prisma.service';

type TokenWithAccount = Prisma.ApiTokenGetPayload<{
  include: { user: { include: { workspace: true } } };
}>;

interface TokenUses {
  count: number;
  lastUsedAt: Date;
  written: Promise<void>;
}

@Injectable()
export class ApiTokenStore {
  private readonly lookups = new SharedWork<TokenWithAccount | null>();
  private readonly waiting = new Map<string, TokenUses>();
  private readonly writing = new Map<string, Promise<void>>();

  constructor(private readonly prisma: PrismaService) {}

  find(tokenHash: string): Promise<TokenWithAccount | null> {
    return this.lookups.run(tokenHash, () =>
      this.prisma.apiToken.findUnique({
        where: { tokenHash },
        include: { user: { include: { workspace: true } } },
      }),
    );
  }

  recordUse(id: string, now: Date): Promise<void> {
    const joined = this.waiting.get(id);
    if (joined) {
      joined.count += 1;
      joined.lastUsedAt = now;
      return joined.written;
    }
    const written = this.writeAfter(this.writing.get(id), id);
    this.waiting.set(id, { count: 1, lastUsedAt: now, written });
    this.writing.set(id, written);
    return written;
  }

  private async writeAfter(
    previous: Promise<void> | undefined,
    id: string,
  ): Promise<void> {
    await previous;
    const uses = this.waiting.get(id);
    this.waiting.delete(id);
    if (!uses) return;
    await this.prisma.apiToken
      .update({
        where: { id },
        data: {
          lastUsedAt: uses.lastUsedAt,
          usageCount: { increment: uses.count },
        },
      })
      .catch(() => undefined);
    if (this.writing.get(id) === uses.written) this.writing.delete(id);
  }
}
