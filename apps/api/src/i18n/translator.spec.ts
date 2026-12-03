import { MissingMessageError, Translator } from './translator';

const ranking = { app: 'Calm', keyword: 'sleep', rank: '#4' };

describe('Translator', () => {
  const translator = new Translator();

  it('words a message in English', () => {
    expect(translator.format('en', 'alerts', 'rankFirst', ranking)).toBe(
      'Calm ranks for sleep for the first time, at #4',
    );
  });

  it('words a message in the pseudo locale and leaves its values alone', () => {
    const text = translator.format('en-XA', 'alerts', 'rankFirst', ranking);

    expect(text).toMatch(/^\[Calm .*#4\]$/);
    expect(text).not.toContain('ranks for');
  });

  it('keeps markup, braces and apostrophes of a value as they are', () => {
    const app = `<b>It's</b> {app} '{x}'`;

    expect(
      translator.format('en', 'alerts', 'rankFirst', { ...ranking, app }),
    ).toBe(`${app} ranks for sleep for the first time, at #4`);
  });

  it('binds a locale and a namespace', () => {
    const translate = translator.bind('en', 'alerts');

    expect(translate('rankFirst', ranking)).toBe(
      'Calm ranks for sleep for the first time, at #4',
    );
  });

  it('names the key of a message no catalog holds', () => {
    const unknown = () =>
      translator.format('en', 'alerts', 'nope' as 'rankFirst', ranking);

    expect(unknown).toThrow(MissingMessageError);
    expect(unknown).toThrow('alerts.nope');
  });

  it('refuses a message with a value missing', () => {
    expect(() =>
      translator.format('en', 'alerts', 'rankFirst', { app: 'Calm' }),
    ).toThrow('keyword');
  });
});
