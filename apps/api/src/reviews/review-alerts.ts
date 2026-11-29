import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AlertPayload } from '@asobeast/shared';
import { AlertsDispatcher } from '../alerts/alerts.dispatcher';
import { Env } from '../config/env';
import type { ReviewResult } from '../store-providers/types';
import {
  ReviewAlertApp,
  reviewNegativePayload,
  reviewNewPayload,
} from './review-alert-payloads';

@Injectable()
export class ReviewAlerts {
  private readonly logger = new Logger(ReviewAlerts.name);

  constructor(
    private readonly config: ConfigService<Env, true>,
    private readonly alerts: AlertsDispatcher,
  ) {}

  async announce(app: ReviewAlertApp, reviews: ReviewResult[]): Promise<void> {
    await this.dispatchNegativeAlerts(app, reviews);
    await this.dispatchNewReviewAlerts(app, reviews);
  }

  private async dispatchNegativeAlerts(
    app: ReviewAlertApp,
    reviews: ReviewResult[],
  ): Promise<void> {
    const threshold = this.config.get('ALERT_REVIEW_SCORE_MAX', {
      infer: true,
    });
    for (const review of reviews) {
      if (review.score > threshold) {
        continue;
      }
      await this.dispatchQuietly(
        reviewNegativePayload(app, review, new Date()),
      );
    }
  }

  private async dispatchNewReviewAlerts(
    app: ReviewAlertApp,
    reviews: ReviewResult[],
  ): Promise<void> {
    if (reviews.length === 0 || !(await this.hasNewReviewListener())) return;
    for (const review of reviews) {
      await this.dispatchQuietly(reviewNewPayload(app, review, new Date()));
    }
  }

  private async hasNewReviewListener(): Promise<boolean> {
    try {
      return await this.alerts.listensTo('review.new');
    } catch (error) {
      this.logger.warn(
        `review alert subscribers unavailable, sending new reviews anyway: ${error instanceof Error ? error.message : String(error)}`,
      );
      return true;
    }
  }

  private async dispatchQuietly(alert: AlertPayload): Promise<void> {
    try {
      await this.alerts.dispatch(alert);
    } catch (error) {
      this.logger.warn(
        `review alert dispatch failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
