import type { CoveragePreviewRequest } from '../contracts/metadata';
import {
  countChars,
  KEYWORD_FIELD_INPUT_LIMIT,
  STORE_FIELD_LIMITS,
} from './limits';

export type CoveragePreviewTextField = Exclude<
  keyof CoveragePreviewRequest,
  'localization' | 'country'
>;

export const COVERAGE_PREVIEW_TEXT_LIMITS: Readonly<
  Record<CoveragePreviewTextField, number>
> = {
  title: KEYWORD_FIELD_INPUT_LIMIT,
  subtitle: KEYWORD_FIELD_INPUT_LIMIT,
  shortDescription: KEYWORD_FIELD_INPUT_LIMIT,
  keywordField: KEYWORD_FIELD_INPUT_LIMIT,
  description: STORE_FIELD_LIMITS.GOOGLE_PLAY.description!.limit,
};

const TEXT_FIELDS = Object.keys(
  COVERAGE_PREVIEW_TEXT_LIMITS,
) as CoveragePreviewTextField[];

export interface CoveragePreviewOverflow {
  field: CoveragePreviewTextField;
  limit: number;
  over: number;
}

export function coveragePreviewOverflow(
  request: CoveragePreviewRequest,
): CoveragePreviewOverflow | null {
  for (const field of TEXT_FIELDS) {
    const text = request[field];
    const limit = COVERAGE_PREVIEW_TEXT_LIMITS[field];
    const chars = text === undefined ? 0 : countChars(text);
    if (chars > limit) return { field, limit, over: chars - limit };
  }
  return null;
}
