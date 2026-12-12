import { readFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { WorkspaceContext } from '../../common/tenancy/workspace-context';
import { DailyBudgetService } from '../../jobs/daily-budget.service';
import { ActionPreviewService } from '../action-preview.service';
import { ActionsDryRunCliModule } from './actions-dry-run-cli.module';
import {
  detectionsReport,
  DryRunCommand,
  parseDraftFile,
  parseDryRunCommand,
  previewReport,
} from './actions-dry-run-command';
import { draftDryRun } from './draft-dry-run';
import { withoutBootWrites } from './read-only-boot';

async function report(
  command: DryRunCommand,
  preview: ActionPreviewService,
  budgets: DailyBudgetService,
): Promise<unknown> {
  const budget = await budgets.estimate();
  if (command.draft && command.appId) {
    const texts = parseDraftFile(await readFile(command.draft.file, 'utf8'));
    const { preview: result } = await draftDryRun(
      {
        appId: command.appId,
        country: command.draft.country,
        texts,
        budget,
        now: command.now,
      },
      { actions: preview },
    );
    return previewReport(
      { ...command, appId: command.appId, draft: command.draft },
      result,
    );
  }
  const context = await preview.context(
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
      .run(command.workspaceId, () =>
        report(
          command,
          app.get(ActionPreviewService),
          app.get(DailyBudgetService),
        ),
      );
    console.log(JSON.stringify(output, null, 2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void main();
