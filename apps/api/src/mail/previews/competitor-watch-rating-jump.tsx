import { batchEmailElement } from '../../alerts/email-format';
import {
  listingBatch,
  listingSection,
  ratingSpike,
  rival,
} from '../../alerts/listing-events.fixture';
import { withPreviewIcons } from './preview-icons';
import { PREVIEW_ALERT_CONTEXT } from './preview-origin';

const jump = ratingSpike();

export default function CompetitorWatchRatingJumpPreview() {
  return batchEmailElement(
    withPreviewIcons({
      ...listingBatch(
        listingSection({
          competitors: [
            {
              app: {
                id: rival.id,
                name: rival.name,
                store: 'APP_STORE',
                country: 'us',
              },
              changes: [],
              ratingSpikes: [jump],
            },
          ],
        }),
        [jump],
      ),
      scope: 'competitors',
    }),
    PREVIEW_ALERT_CONTEXT,
  );
}
