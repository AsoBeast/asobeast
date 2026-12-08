import { Injectable, Logger } from '@nestjs/common';
import { Prisma, Store } from '@prisma/client';
import { appStoreTerritoryOf } from '@asobeast/shared';
import { WorkspaceContext } from '../common/tenancy/workspace-context';
import { PrismaService } from '../prisma/prisma.service';
import {
  FIELD_SYNC_NO_LIVE_VERSION,
  FIELD_SYNC_UNSERVED_APP,
} from './asc-keyword-field-sync.service';
import type { AscListingApi, AscNomination } from './asc-listing-api';
import {
  calendarData,
  eventCalendarOf,
  type EventCalendar,
} from './app-event-calendar';
import {
  AscError,
  AscForbiddenError,
  AscRateLimitedError,
  AscRejectedKeyError,
  isNotFound,
} from './asc-errors';
import {
  countNominations,
  NOMINATION_STATES,
  nominationData,
  type NominationCounts,
} from './featuring-nominations';
import {
  StoreConnectionService,
  type OpenedConnection,
} from './store-connection.service';

const STORE = Store.APP_STORE;

export const FEATURING_ROLE_NEEDED =
  'This App Store Connect key cannot read featuring nominations. Connect a key with the Admin, App Manager or Marketing role.';

export const PROMO_TEXT_ROLE_NEEDED =
  'This App Store Connect key cannot read promotional text. Connect a key with the Admin or App Manager role.';

export const EVENTS_ROLE_NEEDED =
  'This App Store Connect key cannot read in-app events. Connect a key with the Admin, App Manager or Marketing role.';

export interface FeaturingSyncSummary {
  nominations: number;
  promoText: number;
  events: number;
}

interface SyncApp {
  id: string;
  storeAppId: string;
  country: string;
}

interface PromoCounts {
  filled: number;
  total: number;
}

type PromoRead =
  { kind: 'ok'; counts: PromoCounts } | { kind: 'skipped'; message: string };

type NominationsRead =
  | { kind: 'ok'; counts: NominationCounts }
  | { kind: 'refused'; message: string }
  | { kind: 'skipped'; message: string };

type EventsRead =
  | { kind: 'ok'; calendar: EventCalendar }
  | { kind: 'skipped'; message: string };

interface AppReads {
  promo: PromoRead;
  nominations: NominationsRead;
  events: EventsRead | null;
}

type LiveVersionRead =
  | { kind: 'live'; id: string }
  | { kind: 'invisible' }
  | { kind: 'noRelease' }
  | { kind: 'refused' }
  | { kind: 'failed'; message: string };

type UnreadVersion = Extract<
  LiveVersionRead,
  { kind: 'noRelease' | 'refused' }
>;

const unreadPromoOf = (version: UnreadVersion): PromoRead => ({
  kind: 'skipped',
  message:
    version.kind === 'refused'
      ? PROMO_TEXT_ROLE_NEEDED
      : FIELD_SYNC_NO_LIVE_VERSION,
});

const NOTHING_READ: FeaturingSyncSummary = {
  nominations: 0,
  promoText: 0,
  events: 0,
};

const messageOf = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

const skippedOf = (error: unknown) => ({
  kind: 'skipped' as const,
  message: messageOf(error),
});

const eventData = (events: EventsRead | null, readAt: Date) => {
  if (events === null) {
    return {};
  }
  return events.kind === 'ok'
    ? calendarData(events.calendar, readAt)
    : { eventsError: events.message };
};

const nominationsErrorOf = (read: NominationsRead): string | null =>
  read.kind === 'ok' ? null : read.message;

@Injectable()
export class AscFeaturingSync {
  private readonly logger = new Logger(AscFeaturingSync.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly connections: StoreConnectionService,
    private readonly workspace: WorkspaceContext,
  ) {}

  async run(): Promise<FeaturingSyncSummary> {
    const connection = await this.connections.openAppStoreListing();
    if (!connection || connection.status === 'rejected') {
      return NOTHING_READ;
    }
    const apps = await this.prisma.app.findMany({
      where: { store: STORE, isCompetitor: false },
      orderBy: { createdAt: 'asc' },
      select: { id: true, storeAppId: true, country: true },
    });
    const summary = { ...NOTHING_READ };
    for (const app of apps) {
      try {
        const outcome = await this.syncApp(connection, app);
        summary.nominations += outcome.nominations;
        summary.promoText += outcome.promoText;
        summary.events += outcome.events;
      } catch (error) {
        if (
          error instanceof AscRateLimitedError ||
          error instanceof AscRejectedKeyError
        ) {
          throw error;
        }
        this.logger.warn(
          `the featuring reads of app ${app.id} wait for the next sync: ${messageOf(error)}`,
        );
      }
    }
    return summary;
  }

  private async syncApp(
    connection: OpenedConnection<AscListingApi>,
    app: SyncApp,
  ): Promise<FeaturingSyncSummary> {
    const version = await this.liveVersionOf(connection.api, app.storeAppId);
    if (version.kind === 'invisible') {
      await this.recordUnread(app, FIELD_SYNC_UNSERVED_APP);
      return NOTHING_READ;
    }
    if (version.kind === 'failed') {
      await this.recordUnread(app, version.message);
      return NOTHING_READ;
    }
    const promo =
      version.kind === 'live'
        ? await this.promoOf(connection.api, version.id)
        : unreadPromoOf(version);
    let nominations: NominationsRead;
    try {
      nominations = await this.nominationsOf(connection.api, app.storeAppId);
    } catch (error) {
      if (!(error instanceof AscRateLimitedError)) throw error;
      return this.recordBeforeFailing(
        connection,
        app,
        { promo, nominations: skippedOf(error), events: null },
        error,
      );
    }
    let events: EventsRead;
    try {
      events = await this.eventsOf(connection.api, app);
    } catch (error) {
      return this.recordBeforeFailing(
        connection,
        app,
        { promo, nominations, events: skippedOf(error) },
        error,
      );
    }
    await this.record(connection, app, { promo, nominations, events });
    return {
      nominations: nominations.kind === 'ok' ? 1 : 0,
      promoText: promo.kind === 'ok' ? promo.counts.total : 0,
      events: events.kind === 'ok' ? 1 : 0,
    };
  }

  private async recordBeforeFailing(
    connection: OpenedConnection<AscListingApi>,
    app: SyncApp,
    reads: AppReads,
    error: unknown,
  ): Promise<never> {
    await this.record(connection, app, reads).catch((persistError: unknown) => {
      this.logger.warn(
        `the skipped featuring read of app ${app.id} waits for the next sync: ${messageOf(persistError)}`,
      );
    });
    throw error;
  }

  private async liveVersionOf(
    api: AscListingApi,
    storeAppId: string,
  ): Promise<LiveVersionRead> {
    try {
      const live = await api.liveVersion(storeAppId);
      if (live === null) {
        return { kind: 'noRelease' };
      }
      return { kind: 'live', id: live.id };
    } catch (error) {
      if (
        error instanceof AscRateLimitedError ||
        error instanceof AscRejectedKeyError
      ) {
        throw error;
      }
      if (!(error instanceof AscError)) throw error;
      if (error instanceof AscForbiddenError) return { kind: 'refused' };
      if (isNotFound(error)) return { kind: 'invisible' };
      return { kind: 'failed', message: error.message };
    }
  }

  private async promoOf(
    api: AscListingApi,
    versionId: string,
  ): Promise<PromoRead> {
    try {
      const served = await api.versionLocalizations(versionId);
      return {
        kind: 'ok',
        counts: {
          filled: served.filter(
            ({ promotionalText }) => (promotionalText ?? '').trim().length > 0,
          ).length,
          total: served.length,
        },
      };
    } catch (error) {
      if (
        error instanceof AscRateLimitedError ||
        error instanceof AscRejectedKeyError
      ) {
        throw error;
      }
      if (!(error instanceof AscError)) throw error;
      if (error instanceof AscForbiddenError) {
        return { kind: 'skipped', message: PROMO_TEXT_ROLE_NEEDED };
      }
      return { kind: 'skipped', message: error.message };
    }
  }

  private async nominationsOf(
    api: AscListingApi,
    storeAppId: string,
  ): Promise<NominationsRead> {
    let nominations: AscNomination[];
    try {
      nominations = await api.nominations(storeAppId, NOMINATION_STATES);
    } catch (error) {
      if (error instanceof AscForbiddenError) {
        return { kind: 'refused', message: error.message };
      }
      if (
        error instanceof AscRateLimitedError ||
        error instanceof AscRejectedKeyError
      ) {
        throw error;
      }
      if (!(error instanceof AscError)) throw error;
      return { kind: 'skipped', message: error.message };
    }
    return { kind: 'ok', counts: countNominations(nominations, new Date()) };
  }

  private async eventsOf(
    api: AscListingApi,
    app: SyncApp,
  ): Promise<EventsRead> {
    try {
      const events = await api.appEvents(app.storeAppId);
      return {
        kind: 'ok',
        calendar: eventCalendarOf(
          events,
          appStoreTerritoryOf(app.country),
          new Date(),
        ),
      };
    } catch (error) {
      if (
        error instanceof AscRateLimitedError ||
        error instanceof AscRejectedKeyError
      ) {
        throw error;
      }
      if (!(error instanceof AscError)) throw error;
      if (error instanceof AscForbiddenError) {
        return { kind: 'skipped', message: EVENTS_ROLE_NEEDED };
      }
      if (isNotFound(error)) {
        return { kind: 'skipped', message: FIELD_SYNC_UNSERVED_APP };
      }
      return { kind: 'skipped', message: error.message };
    }
  }

  private recordUnread(app: SyncApp, message: string): Promise<unknown> {
    return this.prisma.featuringSync.updateMany({
      where: { appId: app.id },
      data: {
        roleRefused: false,
        nominationsError: message,
        promoError: message,
        eventsError: message,
      },
    });
  }

  private async record(
    connection: OpenedConnection<AscListingApi>,
    app: SyncApp,
    { promo, nominations, events }: AppReads,
  ): Promise<void> {
    const workspaceId = this.workspace.require('a featuring read');
    const readAt = new Date();
    const base = {
      ...(nominations.kind === 'ok' ? nominationData(nominations.counts) : {}),
      ...(promo.kind === 'ok'
        ? { promoFilled: promo.counts.filled, promoTotal: promo.counts.total }
        : {}),
      ...eventData(events, readAt),
      nominationsError: nominationsErrorOf(nominations),
      promoError: promo.kind === 'ok' ? null : promo.message,
      roleRefused: nominations.kind === 'refused',
      readAt,
    };
    const updated = await this.prisma.featuringSync.updateMany({
      where: { appId: app.id },
      data: base,
    });
    if (updated.count > 0) {
      return;
    }
    await this.prisma.withTransaction((tx) =>
      this.createStored(tx, connection, {
        workspaceId,
        appId: app.id,
        ...base,
      }),
    );
  }

  private async createStored(
    tx: Prisma.TransactionClient,
    connection: OpenedConnection<AscListingApi>,
    row: Prisma.FeaturingSyncUncheckedCreateInput,
  ): Promise<void> {
    const active = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "StoreConnection"
      WHERE id = ${connection.id} AND status = 'active'
      FOR SHARE
    `;
    if (active.length === 0) {
      return;
    }
    await tx.featuringSync.create({ data: row });
  }
}
