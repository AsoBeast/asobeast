import { domainToASCII } from 'node:url';
import { applyDecorators } from '@nestjs/common';
import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, isEmail, ValidateBy } from 'class-validator';

export const HIDDEN_CHARACTER_MESSAGE =
  'email holds an invisible character. Type the address instead of pasting it';

const HIDDEN_CHARACTER =
  /[\p{C}\p{Default_Ignorable_Code_Point}\u2800]|(?! )\p{Z}/u;

export function localPartHidesCharacter(localPart: string): boolean {
  return HIDDEN_CHARACTER.test(localPart);
}

export function domainHidesCharacter(domain: string): boolean {
  const asciiName = domainToASCII(domain);
  const characters = [...domain];
  const without = (index: number): string =>
    characters.filter((_, position) => position !== index).join('');
  return characters.some(
    (character, index) =>
      HIDDEN_CHARACTER.test(character) &&
      (asciiName === '' || domainToASCII(without(index)) === asciiName),
  );
}

function showsEveryCharacter(value: unknown): boolean {
  if (typeof value !== 'string' || !isEmail(value)) return true;
  const at = value.lastIndexOf('@');
  return (
    !localPartHidesCharacter(value.slice(0, at)) &&
    !domainHidesCharacter(value.slice(at + 1))
  );
}

export function IsMailAddress(): PropertyDecorator {
  return applyDecorators(
    ApiProperty({ format: 'email' }),
    IsEmail(),
    ValidateBy({
      name: 'isMailAddress',
      validator: {
        validate: showsEveryCharacter,
        defaultMessage: () => HIDDEN_CHARACTER_MESSAGE,
      },
    }),
  );
}
