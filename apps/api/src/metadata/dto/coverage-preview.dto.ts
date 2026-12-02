import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  APP_STORE_LOCALIZATION_IDS,
  AppStoreLocalization,
  COUNTRY_PATTERN,
  COVERAGE_PREVIEW_TEXT_LIMITS,
  CoveragePreviewRequest,
} from '@asobeast/shared';
import {
  IsIn,
  IsString,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

const isPresent = (_: object, value: unknown): boolean => value !== undefined;

export class CoveragePreviewDto implements CoveragePreviewRequest {
  @ApiPropertyOptional({
    example: 'en-US',
    enum: APP_STORE_LOCALIZATION_IDS,
    description:
      'The App Store localization the draft rewrites. Defaults to the home localization, the one the home listing is written in. App Store only.',
  })
  @ValidateIf(isPresent)
  @IsIn(APP_STORE_LOCALIZATION_IDS)
  localization?: AppStoreLocalization;

  @ApiPropertyOptional({
    example: 'us',
    pattern: COUNTRY_PATTERN.source,
    description:
      'The market whose listing the draft rewrites. Defaults to the home storefront. Google Play only.',
  })
  @ValidateIf(isPresent)
  @Matches(COUNTRY_PATTERN)
  country?: string;

  @ApiPropertyOptional({
    example: 'Habit Tracker',
    maxLength: COVERAGE_PREVIEW_TEXT_LIMITS.title,
    description: 'The drafted title. Left out, the live title is kept.',
  })
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(COVERAGE_PREVIEW_TEXT_LIMITS.title)
  title?: string;

  @ApiPropertyOptional({
    example: 'Daily goals and streaks',
    maxLength: COVERAGE_PREVIEW_TEXT_LIMITS.subtitle,
    description:
      'The drafted subtitle. Left out, the live subtitle is kept. App Store only.',
  })
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(COVERAGE_PREVIEW_TEXT_LIMITS.subtitle)
  subtitle?: string;

  @ApiPropertyOptional({
    example: 'Build habits that stick',
    maxLength: COVERAGE_PREVIEW_TEXT_LIMITS.shortDescription,
    description:
      'The drafted short description. Left out, the live one is kept. Google Play only.',
  })
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(COVERAGE_PREVIEW_TEXT_LIMITS.shortDescription)
  shortDescription?: string;

  @ApiPropertyOptional({
    example: 'habit,tracker,streak',
    maxLength: COVERAGE_PREVIEW_TEXT_LIMITS.keywordField,
    description:
      'The drafted keyword field of the localization. Left out, the saved field is kept; an empty string drafts an empty field. App Store only.',
  })
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(COVERAGE_PREVIEW_TEXT_LIMITS.keywordField)
  keywordField?: string;

  @ApiPropertyOptional({
    example: 'Track every habit.',
    maxLength: COVERAGE_PREVIEW_TEXT_LIMITS.description,
    description: 'The drafted description. Left out, the live one is kept.',
  })
  @ValidateIf(isPresent)
  @IsString()
  @MaxLength(COVERAGE_PREVIEW_TEXT_LIMITS.description)
  description?: string;
}
