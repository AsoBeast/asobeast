import { MetadataField, Store } from '@asobeast/shared';
import { ListingDraftTexts } from '../../metadata/draft-coverage';
import { PreviewedAction } from '../action-preview';
import { caseKeywordId, ListingCase } from './listing-case.fixture';

interface Advice {
  field: MetadataField;
  words: string;
}

const COPY_FIELD: Record<Store, MetadataField> = {
  GOOGLE_PLAY: 'title',
  APP_STORE: 'subtitle',
};

const LISTING_ADVICE_RULES = new Set([
  'keyword.add_uncovered',
  'keyword.push_to_top10',
]);

const fieldText = (listing: ListingCase, field: MetadataField): string => {
  if (field === 'title') return listing.title;
  if (field === 'subtitle') return listing.subtitle ?? '';
  if (field === 'shortDescription') return listing.shortDescription ?? '';
  if (field === 'keywordField') return listing.keywordField ?? '';
  return listing.description ?? '';
};

const separatorOf = (field: MetadataField): string =>
  field === 'keywordField' ? ',' : ' ';

const keywordText = (action: PreviewedAction, listing: ListingCase): string =>
  listing.keywords.find(
    (keyword) => caseKeywordId(keyword.text) === action.keywordId,
  )?.text ?? '';

const advisedPlacement = (action: PreviewedAction): Advice | undefined =>
  (action.evidence as { placements?: Advice[] }).placements?.[0];

function adviceOf(
  action: PreviewedAction,
  listing: ListingCase,
): Advice | null {
  if (!LISTING_ADVICE_RULES.has(action.rule) || action.withheld) return null;
  return (
    advisedPlacement(action) ?? {
      field: COPY_FIELD[listing.store],
      words: keywordText(action, listing),
    }
  );
}

export function draftFor(
  action: PreviewedAction,
  listing: ListingCase,
): ListingDraftTexts | null {
  const advice = adviceOf(action, listing);
  if (!advice) return null;
  const current = fieldText(listing, advice.field);
  return {
    [advice.field]:
      current.length === 0
        ? advice.words
        : `${current}${separatorOf(advice.field)}${advice.words}`,
  };
}
