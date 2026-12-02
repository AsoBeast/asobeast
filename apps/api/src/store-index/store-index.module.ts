import { Module } from '@nestjs/common';
import { SearchSourceEpochs } from './search-source-epochs';

@Module({
  providers: [SearchSourceEpochs],
  exports: [SearchSourceEpochs],
})
export class StoreIndexModule {}
