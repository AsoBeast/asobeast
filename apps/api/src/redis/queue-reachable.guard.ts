import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { FailFastRedis } from './fail-fast-redis';
import { QUEUES_WORK_KEY, type QueuesWorkFor } from './queues-work.decorator';

@Injectable()
export class QueueReachableGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly redis: FailFastRedis,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const queuesWork = this.reflector.getAllAndOverride<
      QueuesWorkFor | undefined
    >(QUEUES_WORK_KEY, [context.getHandler(), context.getClass()]);
    const request = context.switchToHttp().getRequest<Request>();
    if (queuesWork?.(request.body)) await this.redis.takesWrites();
    return true;
  }
}
