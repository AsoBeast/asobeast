import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ReviewReplyTemplate as ReplyTemplateRow } from '@prisma/client';
import {
  type CreateReviewReplyTemplateRequest,
  REVIEW_REPLY_TEMPLATES_MAX,
  type ReviewReplyTemplate,
  type ReviewReplyTemplateList,
  type UpdateReviewReplyTemplateRequest,
} from '@asobeast/shared';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { isUniqueViolation } from '../prisma/unique-violation';

const REPLY_TEMPLATE_LOCK = 5_731_849;

const toReplyTemplate = (row: ReplyTemplateRow): ReviewReplyTemplate => ({
  id: row.id,
  name: row.name,
  text: row.text,
  store: row.store,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const refuseNameInUse = (error: unknown): never => {
  throw isUniqueViolation(error)
    ? new ConflictException('A template with that name already exists')
    : error;
};

const notFound = (id: string) =>
  new NotFoundException(`Reply template ${id} not found`);

@Injectable()
export class ReplyTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly workspace: WorkspaceContext,
  ) {}

  async list(): Promise<ReviewReplyTemplateList> {
    const rows = await this.prisma.reviewReplyTemplate.findMany({
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
    });
    return { templates: rows.map(toReplyTemplate) };
  }

  async create({
    name,
    text,
    store,
  }: CreateReviewReplyTemplateRequest): Promise<ReviewReplyTemplate> {
    const workspaceId = this.workspace.require('a reply template');
    const row = await this.prisma
      .withTransaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(${REPLY_TEMPLATE_LOCK}::int, hashtext(${workspaceId}))`;
        if (
          (await tx.reviewReplyTemplate.count()) >= REVIEW_REPLY_TEMPLATES_MAX
        ) {
          throw new ForbiddenException(
            `A workspace can have at most ${REVIEW_REPLY_TEMPLATES_MAX} reply templates`,
          );
        }
        return tx.reviewReplyTemplate.create({
          data: { workspaceId, name, text, store },
        });
      })
      .catch(refuseNameInUse);
    return toReplyTemplate(row);
  }

  async update(
    id: string,
    { name, text, store }: UpdateReviewReplyTemplateRequest,
  ): Promise<ReviewReplyTemplate> {
    if (name === undefined && text === undefined && store === undefined) {
      throw new BadRequestException('Send a name, a text or a store');
    }
    const [row] = await this.prisma.reviewReplyTemplate
      .updateManyAndReturn({ where: { id }, data: { name, text, store } })
      .catch(refuseNameInUse);
    if (!row) throw notFound(id);
    return toReplyTemplate(row);
  }

  async remove(id: string): Promise<void> {
    const { count } = await this.prisma.reviewReplyTemplate.deleteMany({
      where: { id },
    });
    if (count === 0) throw notFound(id);
  }
}
