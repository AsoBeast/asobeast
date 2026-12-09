import { batchEmailElement } from '../../alerts/email-format';
import {
  appDelisted,
  appUnlistedMarket,
  funnelSpike,
  listingBatch,
  listingSection,
  newMarkets,
  ratingDropped,
  reviewSpike,
} from '../../alerts/listing-events.fixture';
import { withPreviewIcons } from './preview-icons';
import { PREVIEW_ALERT_CONTEXT } from './preview-origin';

const drop = ratingDropped({
  version: '2.4',
  release: { version: '2.4', releasedOn: '2026-10-30' },
});
const spike = reviewSpike();
const delisted = appDelisted();
const unlisted = appUnlistedMarket();
const featured = funnelSpike({
  evidence: { kind: 'story', title: 'Focus apps' },
});
const newMarket = newMarkets();

export default function DailyAppUpdateListingEventsPreview() {
  return batchEmailElement(
    withPreviewIcons(
      listingBatch(
        listingSection({
          availability: [delisted, unlisted],
          ratingDrops: [drop],
          reviewSpikes: [spike],
          funnelSpikes: [featured, newMarket],
        }),
        [delisted, unlisted, drop, spike, featured, newMarket],
      ),
    ),
    PREVIEW_ALERT_CONTEXT,
  );
}
