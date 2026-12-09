import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import type { AccountUser } from './auth.types';
import { UpdatePreferencesDto } from './dto/update-preferences.dto';
import { preferenceChanges } from './time-preferences';

@Injectable()
export class AccountPreferencesService {
  constructor(private readonly prisma: PrismaService) {}

  async update(
    user: AccountUser,
    dto: UpdatePreferencesDto,
  ): Promise<AccountUser> {
    const changes = preferenceChanges(dto);
    if (Object.keys(changes).length === 0) return user;
    return this.prisma.user.update({
      where: { id: user.id },
      data: changes,
      include: { workspace: true },
    });
  }
}
