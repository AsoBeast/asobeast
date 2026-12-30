import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Store } from '@prisma/client';
import {
  AppStoreLocalization,
  DefaultingListing,
  LintContext,
  MetadataAssistantResult,
  MetadataAssistantStatus,
  MetadataField,
  tokenize,
} from '@asobeast/shared';
import { AiGateway } from '../ai/ai-gateway.service';
import { KeywordTurns } from '../keyword-load/keyword-turns.service';
import { storedKeywordFields } from '../keywords/keyword-field-index';
import { judgedListingLanguages } from '../keywords/listing-languages';
import { readersOf } from '../keywords/localization-markets';
import { KeywordsService } from '../keywords/keywords.service';
import { PrismaService } from '../prisma/prisma.service';
import { backsKeyword } from './claim-blocks';
import { loadOwnListing, loadPaid } from './own-names';
import { MetadataAssistantDto } from './dto/metadata-assistant.dto';
import {
  buildAssistantContext,
  currentValue,
  draftSchema,
  LocalizationTarget,
  SYSTEM_PROMPT,
  validateDrafts,
} from './metadata-drafts';
import { fieldPhrases, keywordFieldOf } from './listing-surfaces';
import { MetadataService } from './metadata.service';
import { LATEST_HOME_LISTING } from '../apps/listing';
import { safeToSuggest } from '../keywords/keyword-class';

const DEFAULT_FIELDS: Record<Store, MetadataField[]> = {
  APP_STORE: ['title', 'subtitle', 'keywordField'],
  GOOGLE_PLAY: ['title', 'shortDescription', 'description'],
};

interface AssistantApp {
  id: string;
  store: Store;
  country: string;
  defaultLocalization: string | null;
  name: string | null;
  storeAppId: string;
}

@Injectable()
export class MetadataAssistantService {
  constructor(
    private readonly ai: AiGateway,
    private readonly prisma: PrismaService,
    private readonly keywords: KeywordsService,
    private readonly metadata: MetadataService,
    private readonly turns: KeywordTurns,
  ) {}

  status(): MetadataAssistantStatus {
    return { configured: this.ai.configured, model: this.ai.model };
  }

  async generate(
    appId: string,
    dto: MetadataAssistantDto,
    userId: string,
  ): Promise<MetadataAssistantResult> {
    const model = this.ai.requireModel();
    const app = await this.ensureApp(appId);
    const target = await this.localizationTarget(app, dto.localization);
    const fields = this.resolveFields(app.store, dto.fields);
    const [audit, tracked, competitors, ownListing, paid] =
      await this.turns.during(appId, () => this.readSources(app));
    const { ownNames } = ownListing;

    const targets = tracked.filter(
      (item) =>
        item.active &&
        safeToSuggest(item) &&
        backsKeyword({ ...ownListing, paid }, item.text),
    );
    const competitorTitles = competitors
      .map((competitor) => competitor.snapshots[0]?.title)
      .filter((title): title is string => Boolean(title));
    const competitorNames = competitors
      .map((competitor) => competitor.name)
      .filter((name): name is string => Boolean(name));

    const { output } = await this.ai.spend(
      { feature: 'metadataDrafts', appId, userId },
      {
        system: SYSTEM_PROMPT,
        content: [
          {
            type: 'text',
            text: buildAssistantContext(
              app.store,
              fields,
              audit,
              targets,
              competitorTitles,
              dto.instructions,
              target,
            ),
          },
        ],
        schema: draftSchema(fields),
      },
    );

    const base: LintContext = {
      titleWords: tokenize(currentValue(audit, 'title')),
      subtitleWords: tokenize(currentValue(audit, 'subtitle')),
      brandTokens: tokenize(app.name ?? ''),
      competitorNames,
      trackedKeywords: targets.map((item) => item.text),
      ownNames:
        app.store === Store.APP_STORE && app.name ? [app.name] : ownNames,
      languages: [
        ...judgedListingLanguages(
          app,
          app.country,
          target?.localization ?? null,
        ),
      ],
    };

    const drafts = validateDrafts(output, app.store, fields, base);
    const missing = fields.filter(
      (field) => !drafts.some((draft) => draft.field === field),
    );
    if (missing.length > 0) {
      throw new BadGatewayException(
        `The assistant did not return drafts for: ${missing.join(', ')}; please try again.`,
      );
    }

    return {
      model,
      localization: target?.localization ?? null,
      drafts,
    };
  }

  private resolveFields(
    store: Store,
    requested?: MetadataField[],
  ): MetadataField[] {
    const supported = DEFAULT_FIELDS[store];
    if (!requested || requested.length === 0) {
      return supported;
    }
    const unsupported = requested.filter((field) => !supported.includes(field));
    if (unsupported.length > 0) {
      throw new BadRequestException(
        `${store} does not support drafting: ${unsupported.join(', ')}. Draftable fields: ${supported.join(', ')}.`,
      );
    }
    return [...new Set(requested)];
  }

  private async localizationTarget(
    app: { id: string; store: Store } & DefaultingListing,
    localization?: AppStoreLocalization,
  ): Promise<LocalizationTarget | undefined> {
    if (!localization) {
      return undefined;
    }
    if (app.store !== Store.APP_STORE) {
      throw new BadRequestException(
        `${app.store} does not support drafting a localization. Send the request without localization.`,
      );
    }
    const [markets, stored] = await Promise.all([
      this.keywords.keywordCountries(app.id),
      storedKeywordFields(this.prisma, app.id),
    ]);
    return {
      localization,
      storefronts: readersOf(
        app,
        localization,
        markets.map((market) => market.country),
      ).map(({ country }) => country),
      keywordField: keywordFieldOf(fieldPhrases(stored), localization),
    };
  }

  private async readSources(app: AssistantApp) {
    const reads = [
      this.metadata.audit(app.id, app.country),
      this.keywords.listTracked(app.id, undefined, app.country, {
        brandFacts: true,
      }),
      this.prisma.app.findMany({
        where: { primaryAppId: app.id },
        select: {
          name: true,
          snapshots: {
            ...LATEST_HOME_LISTING,
            select: { title: true },
          },
        },
      }),
      loadOwnListing(this.prisma, app),
      loadPaid(this.prisma, app.id),
    ] as const;
    await Promise.allSettled(reads);
    return Promise.all(reads);
  }

  private async ensureApp(appId: string): Promise<AssistantApp> {
    const app = await this.prisma.app.findFirst({
      where: { id: appId },
      select: {
        id: true,
        store: true,
        country: true,
        defaultLocalization: true,
        name: true,
        storeAppId: true,
      },
    });
    if (!app) {
      throw new NotFoundException(`App ${appId} not found`);
    }
    return app;
  }
}
