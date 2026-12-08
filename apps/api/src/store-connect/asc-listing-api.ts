import { type AscRequester, createdResource } from './asc-requester';
import { ASC_PAGE_SIZE } from './asc-analytics-api';

export interface AscAppVersionLocalization {
  locale: string;
  keywords: string;
  promotionalText: string | null;
  description: string | null;
}

export interface AscLiveVersion {
  id: string;
  version: string | null;
}

export type AscNominationState = 'DRAFT' | 'SUBMITTED';

export interface AscNomination {
  id: string;
  state: string;
  submittedDate: string | null;
  publishStartDate: string | null;
  publishEndDate: string | null;
}

export interface AscEventSchedule {
  territories: string[];
  eventStart: string | null;
  eventEnd: string | null;
}

export interface AscAppEvent {
  id: string;
  state: string;
  schedules: AscEventSchedule[];
  archivedSchedules: AscEventSchedule[];
}

const stringOrNull = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

export const ascDateOf = (value: string | null): Date | null => {
  const parsed = value === null ? NaN : Date.parse(value);
  return Number.isNaN(parsed) ? null : new Date(parsed);
};

const scheduleOf = (value: unknown): AscEventSchedule => {
  const schedule = (value ?? {}) as Record<string, unknown>;
  const territories = schedule.territories;
  return {
    territories:
      Array.isArray(territories) &&
      territories.every((territory) => typeof territory === 'string')
        ? territories
        : [],
    eventStart: stringOrNull(schedule.eventStart),
    eventEnd: stringOrNull(schedule.eventEnd),
  };
};

const schedulesOf = (value: unknown): AscEventSchedule[] =>
  Array.isArray(value) ? value.map(scheduleOf) : [];

const READY_FOR_SALE = 'READY_FOR_SALE';

const releasedOn = ({
  attributes,
}: {
  attributes?: { createdDate?: string };
}): number => Date.parse(attributes?.createdDate ?? '') || 0;

export class AscListingApi {
  constructor(private readonly requester: AscRequester) {}

  async liveVersion(appId: string): Promise<AscLiveVersion | null> {
    const versions = await this.requester.page<{
      versionString?: string;
      createdDate?: string;
    }>(
      `/v1/apps/${encodeURIComponent(appId)}/appStoreVersions?filter[appStoreState]=${READY_FOR_SALE}&filter[platform]=IOS&fields[appStoreVersions]=versionString,createdDate&limit=${ASC_PAGE_SIZE}`,
    );
    const withVersion = versions.filter(
      ({ attributes }) => typeof attributes?.versionString === 'string',
    );
    const newest = withVersion.sort(
      (left, right) => releasedOn(right) - releasedOn(left),
    );
    const live = newest[0];
    return live
      ? { id: live.id, version: live.attributes?.versionString ?? null }
      : null;
  }

  async versionLocalizations(
    versionId: string,
  ): Promise<AscAppVersionLocalization[]> {
    const resources = await this.requester.page<{
      locale?: string;
      keywords?: string;
      promotionalText?: string;
      description?: string;
    }>(
      `/v1/appStoreVersions/${encodeURIComponent(versionId)}/appStoreVersionLocalizations?fields[appStoreVersionLocalizations]=locale,keywords,promotionalText,description&limit=${ASC_PAGE_SIZE}`,
    );
    return resources.flatMap(({ attributes }) =>
      attributes?.locale
        ? [
            {
              locale: attributes.locale,
              keywords: attributes.keywords ?? '',
              promotionalText: attributes.promotionalText ?? null,
              description: attributes.description ?? null,
            },
          ]
        : [],
    );
  }

  async primaryLocale(appId: string): Promise<string | null> {
    const response = await this.requester.send({
      method: 'GET',
      path: `/v1/apps/${encodeURIComponent(appId)}?fields[apps]=primaryLocale`,
    });
    const { attributes } = createdResource<{ primaryLocale?: unknown }>(
      response,
    );
    return typeof attributes?.primaryLocale === 'string'
      ? attributes.primaryLocale
      : null;
  }

  async nominations(
    appId: string,
    states: readonly AscNominationState[],
  ): Promise<AscNomination[]> {
    const nominations: AscNomination[] = [];
    for (const state of states) {
      nominations.push(...(await this.nominationsIn(appId, state)));
    }
    return nominations;
  }

  private async nominationsIn(
    appId: string,
    state: AscNominationState,
  ): Promise<AscNomination[]> {
    const resources = await this.requester.page<{
      state?: string;
      submittedDate?: string;
      publishStartDate?: string;
      publishEndDate?: string;
    }>(
      `/v1/nominations?filter[state]=${state}&filter[relatedApps]=${encodeURIComponent(appId)}&fields[nominations]=state,submittedDate,publishStartDate,publishEndDate&limit=${ASC_PAGE_SIZE}`,
    );
    return resources.map(({ id, attributes }) => ({
      id,
      state: attributes?.state ?? '',
      submittedDate: attributes?.submittedDate ?? null,
      publishStartDate: attributes?.publishStartDate ?? null,
      publishEndDate: attributes?.publishEndDate ?? null,
    }));
  }

  async appEvents(appId: string): Promise<AscAppEvent[]> {
    const resources = await this.requester.page<{
      eventState?: string;
      territorySchedules?: unknown;
      archivedTerritorySchedules?: unknown;
    }>(
      `/v1/apps/${encodeURIComponent(appId)}/appEvents?fields[appEvents]=eventState,territorySchedules,archivedTerritorySchedules&limit=${ASC_PAGE_SIZE}`,
    );
    return resources.map(({ id, attributes }) => ({
      id,
      state: attributes?.eventState ?? '',
      schedules: schedulesOf(attributes?.territorySchedules),
      archivedSchedules: schedulesOf(attributes?.archivedTerritorySchedules),
    }));
  }
}
