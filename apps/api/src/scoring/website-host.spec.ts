import { websiteHostOf } from './website-host';

describe('websiteHostOf', () => {
  it.each([
    ['https://www.Acme-Notes.com:8080/about?ref=store#team'],
    ['www.acme-notes.com'],
    ['www.acme-notes.com:8080/about'],
    ['https://user:pw@www.acme-notes.com'],
    ['https://www.acme-notes.com.'],
    [' https://www.acme-notes.com '],
  ])('reads the host of %s', (website) => {
    expect(websiteHostOf(website)).toBe('www.acme-notes.com');
  });

  it('reads back the host it stored', () => {
    const host = websiteHostOf('https://münchen.example/start');

    expect(host).toBe('xn--mnchen-3ya.example');
    expect(websiteHostOf(host ?? undefined)).toBe(host);
  });

  it.each([[undefined], [''], ['https://'], ['not a website'], ['.']])(
    'answers nothing for %s',
    (website) => {
      expect(websiteHostOf(website)).toBeNull();
    },
  );
});
