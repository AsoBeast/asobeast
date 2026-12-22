import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  domainHidesCharacter,
  HIDDEN_CHARACTER_MESSAGE,
  IsMailAddress,
  localPartHidesCharacter,
} from './mail-address.decorator';

class AddressFixture {
  @IsMailAddress()
  email!: string;
}

async function messagesFor(email: unknown): Promise<string[]> {
  const errors = await validate(plainToInstance(AddressFixture, { email }));
  return errors.flatMap((error) => Object.values(error.constraints ?? {}));
}

describe('IsMailAddress', () => {
  it.each([
    ['a plain address', 'person@example.net'],
    ['dots and a plus tag', 'p.erson+tag@example.net'],
    ['an apostrophe', "o'brien@example.net"],
    ['a quoted space', '"a b"@example.net'],
    ['an accented letter before the @', 'jos\u00e9@example.net'],
    ['a Chinese local part', '\u7528\u6237@example.net'],
    ['an accented domain', 'person@b\u00fccher.example'],
    [
      'a Persian domain whose joiner changes its ASCII name',
      'person@\u0646\u0627\u0645\u0647\u200c\u0627\u06cc.example',
    ],
    ['an emoji domain without a selector', 'me@i\u2764.example'],
    ['a keycap domain without a selector', 'me@1\u20e3.example'],
  ])('accepts %s', async (_case, email) => {
    await expect(messagesFor(email)).resolves.toEqual([]);
  });

  it.each([
    ['a zero width space before the @', 'per\u200bson@example.net'],
    ['a leading byte order mark', '\ufeffperson@example.net'],
    ['a soft hyphen before the @', 'per\u00adson@example.net'],
    ['a Hangul filler before the @', 'per\u3164son@example.net'],
    ['a blank braille pattern before the @', 'per\u2800son@example.net'],
    ['an em space before the @', 'per\u2003son@example.net'],
    ['a joiner before the @', 'per\u200cson@example.net'],
    ['a control character inside quotes', '"per\u0001son"@example.net'],
    ['a zero width space in the domain', 'person@exa\u200bmple.net'],
    ['a soft hyphen in the domain', 'person@exa\u00admple.net'],
    ['a zero width space after the last letter', 'person@example.net\u200b'],
    ['a variation selector in the domain', 'person@exa\ufe0fmple.net'],
    ['a variation selector after the last letter', 'person@example.net\ufe0f'],
    ['a variation selector after an emoji', 'me@i\u2764\ufe0f.example'],
    ['stacked variation selectors', 'me@i\u2764\ufe0f\ufe0f.example'],
    ['a variation selector in a keycap', 'me@1\ufe0f\u20e3.example'],
    [
      'a variation selector after a combining mark',
      'person@bu\u0308\ufe0fcher.example',
    ],
    [
      'a variation selector after a Thai tone mark',
      'person@\u0e44\u0e21\u0e49\ufe0f.example',
    ],
    ['a joiner that leaves no ASCII name', 'person@exa\u200cmple.net'],
    [
      'a zero width space beside a joiner that counts',
      'person@\u0646\u0627\u0645\u0647\u200c\u0627\u06cc\u200b.example',
    ],
  ])('refuses %s', async (_case, email) => {
    await expect(messagesFor(email)).resolves.toEqual([
      HIDDEN_CHARACTER_MESSAGE,
    ]);
  });

  it.each([
    ['text that is no address', 'not-an-address'],
    ['text that is no address and hides a character', 'not-an\u200b-address'],
    [
      'a domain past the allowed length',
      `me@${'\u0646\u200c'.repeat(500)}.net`,
    ],
    ['a number', 42],
    ['null', null],
    ['undefined', undefined],
  ])('leaves %s to the rule for addresses', async (_case, email) => {
    await expect(messagesFor(email)).resolves.toEqual([
      'email must be an email',
    ]);
  });
});

describe('localPartHidesCharacter', () => {
  it.each([
    ['person', false],
    ['"a b"', false],
    ['jos\u00e9', false],
    ['per\u200bson', true],
    ['per\u200dson', true],
    ['person\ufe0f', true],
  ])('answers %j with %s', (localPart, hides) => {
    expect(localPartHidesCharacter(localPart)).toBe(hides);
  });
});

describe('domainHidesCharacter', () => {
  it.each([
    ['example.net', false],
    ['b\u00fccher.example', false],
    ['\u0646\u0627\u0645\u0647\u200c\u0627\u06cc.example', false],
    ['exa\u200bmple.net', true],
    ['exa\u200cmple.net', true],
    ['example.net\ufe0f', true],
  ])('answers %j with %s', (domain, hides) => {
    expect(domainHidesCharacter(domain)).toBe(hides);
  });
});
