import type { AiProvider } from '@asobeast/shared';
import { Injectable } from '@nestjs/common';
import { AiCallRequest, AiGateway } from '../ai/ai-gateway.service';
import { AiCompletion, AiStructuredRequest } from '../ai/openai.client';
import {
  CREATIVE_OBSERVATIONS_JSON_SCHEMA,
  CreativeInputs,
  CreativeObservations,
  MAX_ANALYZED_SCREENSHOTS,
  parseObservations,
  sentCompetitorIcons,
} from './creative/creative-observations';
import { CreativeImages } from './creative/creative-images';
import {
  buildCreativeContent,
  CREATIVE_SYSTEM_PROMPT,
} from './creative/creative-prompt';

const creativeCall = (appId: string, userId: string | null): AiCallRequest => ({
  feature: 'creativeAnalysis',
  appId,
  userId,
});

export interface CreativeAnalysis {
  observations: CreativeObservations;
  model: string;
}

@Injectable()
export class AuditAiService {
  constructor(
    private readonly ai: AiGateway,
    private readonly images: CreativeImages,
  ) {}

  get configured(): boolean {
    return this.ai.configured;
  }

  get model(): string | null {
    return this.ai.model;
  }

  get provider(): AiProvider | null {
    return this.ai.provider;
  }

  reserve(appId: string, userId: string | null): Promise<string> {
    return this.ai.reserve(creativeCall(appId, userId));
  }

  release(aiCallId: string): Promise<void> {
    return this.ai.release(aiCallId);
  }

  observe(
    inputs: CreativeInputs,
    appId: string,
    userId: string | null,
  ): Promise<CreativeAnalysis> {
    return this.analyze(inputs, (request) =>
      this.ai.spend(creativeCall(appId, userId), request),
    );
  }

  observeReserved(
    inputs: CreativeInputs,
    aiCallId: string,
  ): Promise<CreativeAnalysis> {
    return this.analyze(inputs, (request) => this.ai.charge(aiCallId, request));
  }

  private async analyze(
    inputs: CreativeInputs,
    call: (request: AiStructuredRequest) => Promise<AiCompletion>,
  ): Promise<CreativeAnalysis> {
    const { output, model } = await call({
      system: CREATIVE_SYSTEM_PROMPT,
      content: await this.images.inline(buildCreativeContent(inputs)),
      schema: {
        name: 'creative_observations',
        schema: CREATIVE_OBSERVATIONS_JSON_SCHEMA,
      },
      background: true,
    });
    return {
      model,
      observations: parseObservations(output, {
        icon: inputs.iconUrl !== null,
        screenshots: Math.min(
          inputs.screenshotUrls.length,
          MAX_ANALYZED_SCREENSHOTS,
        ),
        competitorIcons: sentCompetitorIcons(inputs).length,
      }),
    };
  }
}
