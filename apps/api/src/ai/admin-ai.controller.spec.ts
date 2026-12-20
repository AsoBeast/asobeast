import { NotFoundException } from '@nestjs/common';
import type { User } from '@prisma/client';
import { SESSION_ONLY_KEY } from '../auth/decorators/session-only.decorator';
import { DEFAULT_WORKSPACE_ID } from '../common/tenancy/default-workspace';
import { AdminAiController } from './admin-ai.controller';
import { AiSettingsService } from './ai-settings.service';

const user = (role: string, workspaceId: string) =>
  ({ role, workspaceId }) as User;

describe('AdminAiController', () => {
  const getState = jest.fn().mockResolvedValue(undefined);
  const save = jest.fn().mockResolvedValue(undefined);
  const testConnection = jest.fn().mockResolvedValue(undefined);
  const settings = {
    getState,
    save,
    testConnection,
  } as unknown as AiSettingsService;
  const controller = new AdminAiController(settings);

  it('marks the controller session-only', () => {
    expect(Reflect.getMetadata(SESSION_ONLY_KEY, AdminAiController)).toBe(true);
  });

  it('returns 404 for non-operator owners and members', () => {
    const tenantOwner = user('owner', 'ws_other');
    const operatorMember = user('member', DEFAULT_WORKSPACE_ID);

    for (const principal of [tenantOwner, operatorMember]) {
      expect(() => controller.get(principal)).toThrow(NotFoundException);
      expect(() => controller.save(principal, {})).toThrow(NotFoundException);
      expect(() => controller.test(principal)).toThrow(NotFoundException);
    }
  });

  it('delegates to AiSettingsService for the platform operator', async () => {
    const operator = user('owner', DEFAULT_WORKSPACE_ID);
    await controller.get(operator);
    await controller.save(operator, { model: 'gpt-4o' });
    await controller.test(operator);

    expect(getState).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ model: 'gpt-4o' });
    expect(testConnection).toHaveBeenCalledTimes(1);
  });
});
