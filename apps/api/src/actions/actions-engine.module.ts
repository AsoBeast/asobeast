import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { KeywordsModule } from '../keywords/keywords.module';
import { MetadataModule } from '../metadata/metadata.module';
import { StoreConnectModule } from '../store-connect/store-connect.module';
import { ActionContextLoader } from './action-context';
import { ActionEventRecorder } from './action-events';
import { ActionFunnelReader } from './action-funnel';
import { ActionOpenedAlerts } from './action-opened-alerts';
import { ActionPreviewService } from './action-preview.service';
import { ActionsGenerator } from './actions.generator';

@Module({
  imports: [AlertsModule, KeywordsModule, MetadataModule, StoreConnectModule],
  providers: [
    ActionContextLoader,
    ActionFunnelReader,
    ActionEventRecorder,
    ActionOpenedAlerts,
    ActionPreviewService,
    ActionsGenerator,
  ],
  exports: [ActionEventRecorder, ActionPreviewService, ActionsGenerator],
})
export class ActionsEngineModule {}
