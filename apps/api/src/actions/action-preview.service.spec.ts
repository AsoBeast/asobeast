import { Store } from '@prisma/client';
import { MetadataAuditResult } from '@asobeast/shared';
import { MetadataService } from '../metadata/metadata.service';
import { ActionContextLoader } from './action-context';
import { ActionPreviewService } from './action-preview.service';
import {
  actionContext,
  contextApp,
  dailyBudget,
} from './rules/rule-context.fixture';

const NOW = new Date('2026-12-08T12:00:00Z');

const audit: MetadataAuditResult = {
  appId: 'app_1',
  store: Store.GOOGLE_PLAY,
  fields: [],
  coverage: [],
  keywordFieldSuggestion: null,
  country: 'us',
};

const build = () => {
  const context = actionContext([contextApp({ store: 'GOOGLE_PLAY' })]);
  const loader = { load: jest.fn().mockResolvedValue(context) };
  const metadata = { audit: jest.fn().mockResolvedValue(audit) };
  const service = new ActionPreviewService(
    loader as unknown as ActionContextLoader,
    metadata as unknown as MetadataService,
  );
  return { service, loader, metadata };
};

describe('ActionPreviewService', () => {
  it('loads only the apps it is asked for', async () => {
    const { service, loader } = build();
    const budget = dailyBudget();

    await service.context(budget, NOW, ['app_1']);

    expect(loader.load).toHaveBeenCalledWith(budget, NOW, ['app_1']);
  });

  it('loads every app when none is named', async () => {
    const { service, loader } = build();
    const budget = dailyBudget();

    await service.context(budget, NOW);

    expect(loader.load).toHaveBeenCalledWith(budget, NOW, undefined);
  });

  it('audits the draft in its market without a localization', async () => {
    const { service, loader, metadata } = build();
    const draft = { title: 'Snap Studio' };

    const preview = await service.preview(
      { appId: 'app_1', country: 'us', draft },
      dailyBudget(),
      NOW,
    );

    expect(metadata.audit).toHaveBeenCalledWith('app_1', 'us', null, draft);
    expect(loader.load).toHaveBeenCalledWith(expect.anything(), NOW, ['app_1']);
    expect(preview).toEqual({ resolves: [], opens: [], held: [] });
  });
});
