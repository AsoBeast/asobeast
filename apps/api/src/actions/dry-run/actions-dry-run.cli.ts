import { readFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { WorkspaceContext } from '../../common/tenancy/workspace-context';
import { DailyBudgetService } from '../../jobs/daily-budget.service';
import { CoveragePreviewService } from '../../metadata/coverage-preview.service';
import { PrismaService } from '../../prisma/prisma.service';
import { ActionPreviewService } from '../action-preview.service';
import { ActionsDryRunCliModule } from './actions-dry-run-cli.module';
import {
  detectionsReport,
  DryRunCommand,
  parseDraftFile,
  parseDryRunCommand,
  previewReport,
} from './actions-dry-run-command';
import { draftDryRun, DraftDryRunServices } from './draft-dry-run';
import { withoutBootWrites } from './read-only-boot';

async function report(
  command: DryRunCommand,
  services: DraftDryRunServices & {
    actions: ActionPreviewService;
    budgets: DailyBudgetService;
  },
): Promise<unknown> {
  const budget = await services.budgets.estimate();
  if (command.draft && command.appId) {
    const texts = parseDraftFile(await readFile(command.draft.file, 'utf8'));
    const { markets, preview } = await draftDryRun(
      {
        appId: command.appId,
        country: command.draft.country,
        texts,
        budget,
        now: command.now,
      },
      services,
    );
    return previewReport(
      { ...command, appId: command.appId, draft: command.draft },
      markets,
      preview,
    );
  }
  const context = await services.actions.context(
    budget,
    command.now,
    command.appId ? [command.appId] : undefined,
  );
  return detectionsReport(command.workspaceId, context, command.now);
}

async function main(): Promise<void> {
  let command: DryRunCommand;
  try {
    command = parseDryRunCommand(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(
    ActionsDryRunCliModule,
    {
      logger: ['warn', 'error'],
      instrument: { instanceDecorator: withoutBootWrites },
    },
  );
  try {
    const output = await app
      .get(WorkspaceContext)
      .run(command.workspaceId, () => {
        const prisma = app.get(PrismaService);
        return report(command, {
          findApp: (appId) =>
            prisma.app.findFirst({
              where: { id: appId },
              select: { store: true, country: true, defaultLocalization: true },
            }),
          coverage: app.get(CoveragePreviewService),
          actions: app.get(ActionPreviewService),
          budgets: app.get(DailyBudgetService),
        });
      });
    console.log(JSON.stringify(output, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main();
