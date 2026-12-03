import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type {
  AppLocalizationsResult,
  KeywordFieldBulkImportResult,
  KeywordFieldBulkImportSkipped,
} from '@asobeast/shared';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { AppLocalizationsService } from '../keywords/app-localizations.service';
import { StoreReportQueue } from './store-report-queue';

const refusesApp = (error: unknown): boolean =>
  error instanceof NotFoundException || error instanceof BadRequestException;

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

@Injectable()
export class KeywordFieldImportService {
  private readonly logger = new Logger(KeywordFieldImportService.name);

  constructor(
    private readonly localizations: AppLocalizationsService,
    private readonly reports: StoreReportQueue,
    private readonly workspace: WorkspaceContext,
  ) {}

  async start(appId: string): Promise<AppLocalizationsResult> {
    const result = await this.localizations.startImport(appId);
    await this.enqueueOrRollBack([appId]);
    return result;
  }

  async startMany(appIds: string[]): Promise<KeywordFieldBulkImportResult> {
    const started: string[] = [];
    const skipped: KeywordFieldBulkImportSkipped[] = [];
    await this.localizations.requireImportConnection();
    for (const appId of appIds) {
      try {
        const outcome = await this.localizations.follow(appId);
        if (outcome === 'started') started.push(appId);
        else skipped.push({ appId, reason: 'following' });
      } catch (error) {
        if (!refusesApp(error)) {
          await this.rollBack(started);
          throw error;
        }
        skipped.push({ appId, reason: 'notEligible' });
      }
    }
    if (started.length > 0) await this.enqueueOrRollBack(started);
    return { started, skipped };
  }

  stop(appId: string): Promise<void> {
    return this.localizations.stopImport(appId);
  }

  private async enqueueOrRollBack(appIds: string[]): Promise<void> {
    try {
      await this.reports.enqueue(
        this.workspace.require('a keyword field import'),
        'APP_STORE',
      );
    } catch (error) {
      await this.rollBack(appIds);
      throw error;
    }
  }

  private async rollBack(appIds: string[]): Promise<void> {
    for (const appId of appIds) {
      await this.localizations.stopImport(appId).catch((rollback: unknown) => {
        this.logger.warn(
          `the keyword field import of app ${appId} stays following after a failed start and the rollback failed too: ${messageOf(rollback)}`,
        );
      });
    }
  }
}
