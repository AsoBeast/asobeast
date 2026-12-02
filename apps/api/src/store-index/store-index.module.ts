import { Module } from '@nestjs/common';
import { SearchSourceEpochs } from './search-source-epochs';
import { StoreIndexService } from './store-index.service';

@Module({
  providers: [SearchSourceEpochs, StoreIndexService],
  exports: [SearchSourceEpochs, StoreIndexService],
})
export class StoreIndexModule {}
