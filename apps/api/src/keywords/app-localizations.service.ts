import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  APP_STORE_LOCALIZATIONS,
  type AppLocalizationItem,
  type AppLocalizationsResult,
  type AppStoreLocalization,
  keywordFieldLocalizations,
} from '@asobeast/shared';
import { type SecretBox } from '../common/crypto/secret-box';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import { isUniqueViolation } from '../prisma/unique-violation';
import { recordAppLocalizations } from './app-localization-records';
import { toAppLocalizationItems } from './app-localizations';
import { loadAppMarkets } from './app-markets';
import {
  fieldSyncOf,
  importConnected,
  importStateOf,
  refuseManagedField,
  STORE_IMPORT_FOLLOWING,
  STORE_IMPORT_NEEDED,
} from './keyword-field-managed';
import { SECRET_BOX } from '../store-connect/secret-box.provider';
import { unlessHomeLocalization } from './home-localization-guard';
import {
  FieldWriteSupersededError,
  KeywordFieldWriter,
  serializeKeywordField,
} from './keyword-field-writer';
import { ensureLocalizedFieldApp, KeywordApp } from './keywords.support';
import { LocalizationCapturePending } from './localization-capture-pending';
import { homeLocalizationOf } from './localization-markets';

export type StoreImportFollow = 'started' | 'following';

const itemOf = (
  result: AppLocalizationsResult,
  localization: AppStoreLocalization,
): AppLocalizationItem | undefined =>
  result.localizations.find((item) => item.localization === localization);

const alreadyShipped = (localization: AppStoreLocalization) =>
  new ConflictException(
    `${APP_STORE_LOCALIZATIONS[localization]} is already one of this app's localizations`,
  );

const notShipped = (localization: AppStoreLocalization) =>
  new NotFoundException(
    `${APP_STORE_LOCALIZATIONS[localization]} is not one of this app's localizations`,
  );

const notRemovable = (app: KeywordApp, localization: AppStoreLocalization) =>
  new ConflictException(
    localization === keywordFieldLocalizations(app.country)[0]
      ? `${APP_STORE_LOCALIZATIONS[localization]} is the default localization of the ${app.country.toUpperCase()} storefront and cannot be removed`
      : `${APP_STORE_LOCALIZATIONS[localization]} is the language of the home listing and cannot be removed`,
  );

@Injectable()
export class AppLocalizationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly writer: KeywordFieldWriter,
    private readonly workspace: WorkspaceContext,
    private readonly capturePending: LocalizationCapturePending,
    @Inject(SECRET_BOX) private readonly box: SecretBox | null,
  ) {}

  async list(appId: string): Promise<AppLocalizationsResult> {
    return this.withPending(await ensureLocalizedFieldApp(this.prisma, appId));
  }

  async startImport(appId: string): Promise<AppLocalizationsResult> {
    const app = await ensureLocalizedFieldApp(this.prisma, appId);
    if ((await this.followApp(app)) === 'following') {
      throw new ConflictException(STORE_IMPORT_FOLLOWING);
    }
    return this.withPending(app);
  }

  async follow(appId: string): Promise<StoreImportFollow> {
    return this.followApp(await ensureLocalizedFieldApp(this.prisma, appId));
  }

  async requireImportConnection(): Promise<void> {
    if (!(await importConnected(this.prisma, this.box))) {
      throw new ConflictException(STORE_IMPORT_NEEDED);
    }
  }

  private async followApp(app: KeywordApp): Promise<StoreImportFollow> {
    const state = await importStateOf(this.prisma, this.box, app.id);
    if (state === 'following') return 'following';
    if (state !== 'available') {
      throw new ConflictException(STORE_IMPORT_NEEDED);
    }
    try {
      await this.prisma.keywordFieldSync.create({
        data: {
          appId: app.id,
          workspaceId: this.workspace.require('a keyword field import'),
        },
      });
    } catch (error) {
      if (isUniqueViolation(error)) return 'following';
      throw error;
    }
    return 'started';
  }

  async stopImport(appId: string): Promise<void> {
    const app = await ensureLocalizedFieldApp(this.prisma, appId);
    const removed = await this.prisma.withTransaction(async (tx) => {
      await serializeKeywordField(tx, app.id);
      return tx.keywordFieldSync.deleteMany({ where: { appId: app.id } });
    });
    if (removed.count === 0) {
      throw new NotFoundException('This app does not follow App Store Connect');
    }
  }

  async add(
    appId: string,
    localization: AppStoreLocalization,
  ): Promise<AppLocalizationItem> {
    const app = await ensureLocalizedFieldApp(this.prisma, appId);
    await refuseManagedField(this.prisma, this.box, app.id);
    if (itemOf(await this.resultOf(app), localization)) {
      throw alreadyShipped(localization);
    }
    const inserted = await recordAppLocalizations(this.prisma, [
      {
        appId,
        workspaceId: this.workspace.require('an app localization'),
        localization,
        origin: 'manual',
      },
    ]);
    if (inserted === 0) throw alreadyShipped(localization);
    const added = itemOf(await this.resultOf(app), localization);
    if (!added) throw notShipped(localization);
    return added;
  }

  async remove(
    appId: string,
    localization: AppStoreLocalization,
  ): Promise<void> {
    const app = await ensureLocalizedFieldApp(this.prisma, appId);
    await refuseManagedField(this.prisma, this.box, app.id);
    if (localization === homeLocalizationOf(app)) {
      throw notRemovable(app, localization);
    }
    if (!itemOf(await this.resultOf(app), localization)) {
      throw notShipped(localization);
    }
    try {
      await this.writer.remove(
        app,
        localization,
        unlessHomeLocalization(app.id, localization),
      );
    } catch (error: unknown) {
      if (error instanceof FieldWriteSupersededError) {
        throw notRemovable(app, localization);
      }
      throw error;
    }
  }

  private async withPending(app: KeywordApp): Promise<AppLocalizationsResult> {
    const pending = await this.capturePending.inHomeMarket(app);
    return { ...(await this.resultOf(app)), pending };
  }

  private async resultOf(app: KeywordApp): Promise<AppLocalizationsResult> {
    const [stored, fields, markets, sync, storeImport] = await Promise.all([
      this.prisma.appLocalization.findMany({
        where: { appId: app.id },
        select: { localization: true, origin: true },
      }),
      this.prisma.keywordField.findMany({
        where: { appId: app.id },
        select: { localization: true, phrases: true, updatedAt: true },
      }),
      loadAppMarkets(this.prisma, app),
      fieldSyncOf(this.prisma, app.id),
      importStateOf(this.prisma, this.box, app.id),
    ]);
    return {
      home: app.country,
      markets,
      localizations: toAppLocalizationItems({
        home: app.country,
        defaultLocalization: app.defaultLocalization,
        markets,
        stored,
        fields,
      }),
      storeManaged: storeImport === 'following',
      storeSync:
        sync === null
          ? null
          : {
              at: sync.syncedAt?.toISOString() ?? null,
              version: sync.version,
              error: sync.lastError,
            },
      storeImport,
    };
  }
}
