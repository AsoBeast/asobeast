import {
  ActionPlacement,
  countChars,
  MetadataField,
  PlacementRemoval,
  tokenize,
} from '@asobeast/shared';
import { ListingDraftTexts } from '../../metadata/draft-coverage';
import { withoutWords } from '../../metadata/keyword-field-move';
import { PreviewedAction } from '../action-preview';
import { ListingCase } from './listing-case.fixture';

interface Advice {
  field: MetadataField;
  words: string;
}

interface Placement extends Advice {
  room: boolean;
  removes?: PlacementRemoval;
}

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

const advisedPlacement = (action: PreviewedAction): Placement | undefined =>
  (action.evidence as { placements?: Placement[] }).placements?.find(
    (placement) => placement.room,
  );

function adviceOf(action: PreviewedAction): Placement | null {
  if (!LISTING_ADVICE_RULES.has(action.rule) || action.withheld) return null;
  return advisedPlacement(action) ?? null;
}

export function draftFor(
  action: PreviewedAction,
  listing: ListingCase,
): ListingDraftTexts | null {
  const advice = adviceOf(action);
  if (!advice) return null;
  const current = fieldText(listing, advice.field);
  return {
    [advice.field]:
      current.length === 0
        ? advice.words
        : `${current}${separatorOf(advice.field)}${advice.words}`,
    ...(advice.removes
      ? {
          keywordField: withoutWords(
            listing.keywordField ?? '',
            advice.removes.words.split(','),
          ),
        }
      : {}),
  };
}

const wordsOfField = (field: MetadataField, text: string): string[] =>
  text.split(field === 'keywordField' ? ',' : ' ').filter(Boolean);

export function swappedListing(
  listing: ListingCase,
  placement: ActionPlacement,
  limit: number,
): ListingCase {
  const { field, words, keeps = [] } = placement;
  const separator = separatorOf(field);
  let kept = wordsOfField(field, fieldText(listing, field));
  const joined = () => [...kept, words].join(separator);
  while (countChars(joined()) > limit) {
    const given = kept.filter(
      (word) => !tokenize(word).some((token) => keeps.includes(token)),
    );
    if (given.length === 0) break;
    const weakest = kept.lastIndexOf(given[given.length - 1]);
    kept = kept.filter((_, index) => index !== weakest);
  }
  return { ...listing, [field]: joined() };
}
