import {
  verificationEmail,
  type VerificationEmailProps,
} from './verification-email';

const LINK = 'https://aso.example.com/verify?token=0123456789abcdef';

const ENGLISH_TEXT = [
  'AsoBeast\n',
  'CONFIRM YOUR EMAIL',
  'Confirm ada@example.com to finish setting up your account.',
  `Confirm email address ${LINK}`,
  'The link works for 24 hours. If you did not create an AsoBeast account, ignore this email and nothing happens.',
  'You received this because this address was used to sign up at aso.example.com.',
  'Sent by AsoBeast at aso.example.com',
].join('\n\n');

const render = (over: Partial<VerificationEmailProps> = {}) =>
  verificationEmail({
    origin: 'https://aso.example.com',
    address: 'ada@example.com',
    link: LINK,
    hours: 24,
    ...over,
  });

describe('verificationEmail', () => {
  it('keeps the subject recipients filter on', async () => {
    expect((await render()).subject).toBe('Confirm your asobeast email');
  });

  it('renders the heading, the button and the instance', async () => {
    const { html } = await render();
    expect(html).toContain('Confirm your email');
    expect(html).toContain(`href="${LINK}"`);
    expect(html).toContain('Sent by AsoBeast at aso.example.com');
  });

  it('prints the link once and the expiry in the text part', async () => {
    const { text } = await render();
    expect(text.split(LINK).length - 1).toBe(1);
    expect(text).toContain('The link works for 24 hours.');
  });

  it('asks to finish the account and promises no trial', async () => {
    const { html, text } = await render();
    expect(text).toContain('to finish setting up your account');
    expect(html).not.toMatch(/trial/i);
  });

  it('keeps every English word where no locale is asked for', async () => {
    expect((await render()).text).toBe(ENGLISH_TEXT);
  });

  it('names the instance only where it knows one', async () => {
    const { text } = await render({ origin: null });

    expect(text).toContain('because this address was used to sign up.');
  });

  it('words the whole email in the locale it is sent in', async () => {
    const { subject, html, text } = await render({ locale: 'en-XA' });

    expect(subject).toBe('[Cóñfírm yóûr ášóbéášţ émáíl one two]');
    expect(html).toMatch(/<html[^>]*lang="en-XA"/);
    expect(text).toContain('[Cóñfírm ada@example.com ţó fíñíšh');
    expect(text).toContain('wórkš fór 24 hóûrš');
    expect(text).toContain('áţ aso.example.com. one two three f]');
    for (const english of ['Confirm', 'your account', 'sign up']) {
      expect(text).not.toContain(english);
    }
  });

  it('counts one hour as one', async () => {
    expect((await render({ hours: 1 })).text).toContain(
      'The link works for 1 hour. If',
    );
  });

  it('escapes the address', async () => {
    const { html } = await verificationEmail({
      origin: null,
      address: 'a&b<c>@example.com',
      link: LINK,
      hours: 24,
    });
    expect(html).toContain('a&amp;b&lt;c&gt;@example.com');
  });

  it('stays far below the clipping threshold', async () => {
    expect(Buffer.byteLength((await render()).html)).toBeLessThan(15_000);
  });
});
