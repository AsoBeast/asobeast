import { listingSegments } from '../listing-segments';
import { tokenize } from '../text';

export interface TitleName {
  text: string;
  standsAlone: boolean;
}

const SPACED_DASH = /\s[-–—]\s/u;
const EXCLAMATION_OR_QUESTION = /[!?¡¿！？]/gu;
const WHITESPACE = /\s/u;

export function titleNameOf(title: string): TitleName {
  const lead = title.split(SPACED_DASH)[0] ?? '';
  const [text = '', ...rest] = listingSegments(
    lead.replace(EXCLAMATION_OR_QUESTION, ' '),
  );
  const separated =
    lead !== title || rest.some((segment) => tokenize(segment).length > 0);
  const oneWord =
    !WHITESPACE.test(title.trim()) || tokenize(title).length === 1;
  return { text, standsAlone: separated || oneWord };
}
