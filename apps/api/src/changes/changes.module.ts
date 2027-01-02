import { Module } from '@nestjs/common';
import { AlertsModule } from '../alerts/alerts.module';
import { StoreConnectModule } from '../store-connect/store-connect.module';
import { StoreProvidersModule } from '../store-providers/store-providers.module';
import { ChangeImpactService } from './change-impact.service';
import { ChangesController } from './changes.controller';
import { ChangesService } from './changes.service';
import { ListingTextBackfillService } from './listing-text-backfill.service';
import { RecentChangesController } from './recent-changes.controller';

@Module({
  imports: [AlertsModule, StoreConnectModule, StoreProvidersModule],
  controllers: [ChangesController, RecentChangesController],
  providers: [ChangesService, ChangeImpactService, ListingTextBackfillService],
  exports: [ChangesService, ListingTextBackfillService],
})
export class ChangesModule {}
