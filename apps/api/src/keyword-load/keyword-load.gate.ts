import { Injectable } from '@nestjs/common';
import { KEYWORD_TURN_WAIT_MS } from '@asobeast/shared';
import { type EndLoad, type KeywordLoad, LoadLane } from './load-lane';

export const LARGE_LIST_FROM = 1_001;

const SMALL_LISTS_BUDGET = 5_000;
const SMALL_LISTS_SHARE = 2_000;
const ONE_LARGE_LIST = 1;

@Injectable()
export class KeywordLoadGate {
  private readonly small = new LoadLane(SMALL_LISTS_BUDGET, SMALL_LISTS_SHARE);
  private readonly large = new LoadLane(ONE_LARGE_LIST);

  enter(
    load: KeywordLoad,
    left: AbortSignal,
    waitMs = KEYWORD_TURN_WAIT_MS,
  ): Promise<EndLoad> {
    const lane = load.keywords < LARGE_LIST_FROM ? this.small : this.large;
    return lane.enter(load, left, waitMs);
  }
}
