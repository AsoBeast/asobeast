import {
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { isKeywordTag, KEYWORD_TAG_RULE } from '@asobeast/shared';

@ValidatorConstraint({ name: 'keywordTag' })
export class KeywordTagConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && isKeywordTag(value);
  }

  defaultMessage(): string {
    return `each tag is ${KEYWORD_TAG_RULE}`;
  }
}
