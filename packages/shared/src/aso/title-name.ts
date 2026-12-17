import { listingSegments } from '../listing-segments';
import { tokenize } from '../text';

export interface TitleName {
  text: string;
  standsAlone: boolean;
}

const SPACED_DASH = /\s[-–—]\s/u;
const EXCLAMATION_OR_QUESTION = /[!?¡¿！？]/gu;
const WHITESPACE = /\s/u;

const withoutExclamations = (title: string): string =>
  title.replace(EXCLAMATION_OR_QUESTION, ' ');

export const titleSegmentsOf = (title: string): string[] =>
  listingSegments(withoutExclamations(title)).filter(
    (segment) => tokenize(segment).length > 0,
  );

export function titleNameOf(title: string): TitleName {
  const lead = title.split(SPACED_DASH)[0] ?? '';
  const [text = '', ...rest] = listingSegments(withoutExclamations(lead));
  const separated =
    lead !== title || rest.some((segment) => tokenize(segment).length > 0);
  const oneWord =
    !WHITESPACE.test(title.trim()) || tokenize(title).length === 1;
  return { text, standsAlone: separated || oneWord };
}
