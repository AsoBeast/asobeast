import {
  type AiSettingsState,
  type AiSettingsTestResult,
} from '@asobeast/shared';
import { Body, Controller, Get, Header, Post, Put } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import type { User } from '@prisma/client';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { SessionOnly } from '../auth/decorators/session-only.decorator';
import { requirePlatformOperator } from '../auth/platform-operator';
import { AiSettingsService } from './ai-settings.service';
import { UpdateAiSettingsDto } from './dto/update-ai-settings.dto';

@ApiTags('admin')
@Controller('admin/ai')
@SessionOnly()
export class AdminAiController {
  constructor(private readonly settings: AiSettingsService) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Read operator AI provider settings' })
  get(@CurrentUser() user: User): Promise<AiSettingsState> {
    requirePlatformOperator(user, 'Cannot GET /admin/ai');
    return this.settings.getState();
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Update operator AI provider settings' })
  @ApiBadRequestResponse({
    description: 'Invalid base URL or settings payload',
  })
  @ApiConflictResponse({
    description:
      'Locked by environment variables or STORE_CONNECT_ENCRYPTION_KEY is missing',
  })
  save(
    @CurrentUser() user: User,
    @Body() body: UpdateAiSettingsDto,
  ): Promise<AiSettingsState> {
    requirePlatformOperator(user, 'Cannot PUT /admin/ai');
    return this.settings.save(body);
  }

  @Post('test')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: 'Test the configured AI provider without charging allowance',
  })
  test(@CurrentUser() user: User): Promise<AiSettingsTestResult> {
    requirePlatformOperator(user, 'Cannot POST /admin/ai/test');
    return this.settings.testConnection();
  }
}
