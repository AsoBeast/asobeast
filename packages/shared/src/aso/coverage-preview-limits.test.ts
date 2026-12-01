import { describe, expect, it } from 'vitest';
import {
  COVERAGE_PREVIEW_TEXT_LIMITS,
  coveragePreviewOverflow,
} from './coverage-preview-limits';

describe('coveragePreviewOverflow', () => {
  it('names a title over its limit with the excess', () => {
    expect(coveragePreviewOverflow({ title: 'x'.repeat(1001) })).toEqual({
      field: 'title',
      limit: 1000,
      over: 1,
    });
  });

  it('names a description over its limit with the excess', () => {
    expect(
      coveragePreviewOverflow({
        title: 'Habit Tracker',
        description: 'x'.repeat(4003),
      }),
    ).toEqual({ field: 'description', limit: 4000, over: 3 });
  });

  it('answers null for every field exactly at its limit', () => {
    expect(
      coveragePreviewOverflow({
        title: 'x'.repeat(COVERAGE_PREVIEW_TEXT_LIMITS.title),
        subtitle: 'x'.repeat(COVERAGE_PREVIEW_TEXT_LIMITS.subtitle),
        keywordField: 'x'.repeat(COVERAGE_PREVIEW_TEXT_LIMITS.keywordField),
        description: 'x'.repeat(COVERAGE_PREVIEW_TEXT_LIMITS.description),
      }),
    ).toBeNull();
    expect(coveragePreviewOverflow({ localization: 'en-US' })).toBeNull();
  });

  it('counts code points, so an emoji is one character', () => {
    expect(coveragePreviewOverflow({ title: '😀'.repeat(1000) })).toBeNull();
    expect(coveragePreviewOverflow({ title: '😀'.repeat(1001) })).toEqual({
      field: 'title',
      limit: 1000,
      over: 1,
    });
  });

  it('names the first field over its limit', () => {
    expect(
      coveragePreviewOverflow({
        subtitle: 'x'.repeat(1002),
        description: 'x'.repeat(5000),
      }),
    ).toEqual({ field: 'subtitle', limit: 1000, over: 2 });
  });
});
