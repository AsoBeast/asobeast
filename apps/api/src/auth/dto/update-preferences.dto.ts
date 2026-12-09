import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsIn,
  IsOptional,
  Validate,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import {
  CLOCK_FORMATS,
  ClockFormat,
  isValidTimeZone,
  TIME_ZONE_MAX_CHARS,
  UpdatePreferencesRequest,
} from '@asobeast/shared';

@ValidatorConstraint({ name: 'timeZone' })
class TimeZoneConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isValidTimeZone(value);
  }

  defaultMessage(): string {
    return 'timeZone is UTC or an IANA time zone such as Europe/Warsaw';
  }
}

export class UpdatePreferencesDto implements UpdatePreferencesRequest {
  @ApiPropertyOptional({
    nullable: true,
    example: 'Europe/Warsaw',
    maxLength: TIME_ZONE_MAX_CHARS,
  })
  @IsOptional()
  @Validate(TimeZoneConstraint)
  timeZone?: string | null;

  @ApiPropertyOptional({ nullable: true, enum: CLOCK_FORMATS })
  @IsOptional()
  @IsIn(CLOCK_FORMATS)
  clockFormat?: ClockFormat | null;
}
