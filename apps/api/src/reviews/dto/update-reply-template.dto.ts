import { PartialType } from '@nestjs/swagger';
import type { UpdateReviewReplyTemplateRequest } from '@asobeast/shared';
import { CreateReplyTemplateDto } from './create-reply-template.dto';

export class UpdateReplyTemplateDto
  extends PartialType(CreateReplyTemplateDto, { skipNullProperties: false })
  implements UpdateReviewReplyTemplateRequest {}
