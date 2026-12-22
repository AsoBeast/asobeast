import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ErrorTracking } from '../observability/error-tracking.service';
import { ObservabilityModule } from '../observability/observability.module';
import { I18nModule } from './i18n.module';
import {
  failureSummary,
  MissingMessageError,
  translator as sharedTranslator,
  Translator,
  type MessageFailure,
} from './translator';

const mockCatalogs: Record<string, Record<string, Record<string, string>>> = {
  en: {
    alerts: {
      rankFirst: '{app} ranks for "{keyword}", at #{position}',
      rankFirstInMarket:
        'Read <b>{app}</b> for {keyword} in {market} < #{position}',
      unnamedApp: 'An app',
    },
    mail: {
      verificationNotice:
        'Works for {hours, plural, one {{hours} hour} other {{hours} hours}}',
      verificationMessage: 'Confirm {address}',
      verificationHeading: 'Confirm your email',
    },
  },
  'en-XA': {
    alerts: { rankFirst: '[{app} ráñkš "{keyword}" #{position}]' },
    mail: {
      verificationNotice: '[{hourz} hóûrš]',
      verificationMessage: '[Cóñfírm {address',
      verificationHeading: '',
    },
  },
};

jest.mock('@asobeast/messages', () => ({
  catalogOf: (locale: string, namespace: string) =>
    mockCatalogs[locale][namespace],
}));

const ranking = { app: 'Calm', keyword: 'sleep', position: 4 };

describe('Translator', () => {
  let translator: Translator;
  let reported: jest.Mock<void, [MessageFailure]>;

  const summaries = (): string =>
    reported.mock.calls.map(([failure]) => failureSummary(failure)).join(' ');

  beforeEach(() => {
    reported = jest.fn<void, [MessageFailure]>();
    translator = new Translator(reported);
  });

  it('words a message in English', () => {
    expect(translator.format('en', 'alerts', 'rankFirst', ranking)).toBe(
      'Calm ranks for "sleep", at #4',
    );
  });

  it('words a message in the locale it is asked for', () => {
    expect(translator.format('en-XA', 'alerts', 'rankFirst', ranking)).toBe(
      '[Calm ráñkš "sleep" #4]',
    );
    expect(reported).not.toHaveBeenCalled();
  });

  it('binds a locale and a namespace', () => {
    const translate = translator.bind('en', 'alerts');

    expect(translate('rankFirst', ranking)).toBe(
      'Calm ranks for "sleep", at #4',
    );
    expect(translate('unnamedApp')).toBe('An app');
  });

  it('keeps markup, braces and apostrophes of a value as they are', () => {
    const app = `<b>It's</b> {app} '{x}'`;

    expect(
      translator.format('en', 'alerts', 'rankFirst', { ...ranking, app }),
    ).toBe(`${app} ranks for "sleep", at #4`);
  });

  it('reads a tag and an angle bracket in a message as plain text', () => {
    expect(
      translator.format('en', 'alerts', 'rankFirstInMarket', {
        ...ranking,
        market: 'US',
      }),
    ).toBe('Read <b>Calm</b> for sleep in US < #4');
  });

  it.each([
    [1, 'Works for 1 hour'],
    [24, 'Works for 24 hours'],
    [1200, 'Works for 1200 hours'],
  ])('picks the plural form of %d and prints it ungrouped', (hours, text) => {
    expect(
      translator.format('en', 'mail', 'verificationNotice', { hours }),
    ).toBe(text);
  });

  describe('when a locale cannot word a message', () => {
    it('words a message the locale lacks in English', () => {
      expect(translator.format('en-XA', 'alerts', 'unnamedApp')).toBe('An app');
    });

    it('words a message whose translation names another argument in English', () => {
      expect(
        translator.format('en-XA', 'mail', 'verificationNotice', {
          hours: 24,
        }),
      ).toBe('Works for 24 hours');
    });

    it('words a translation that is not an ICU message in English', () => {
      expect(
        translator.format('en-XA', 'mail', 'verificationMessage', {
          address: 'ada@example.com',
        }),
      ).toBe('Confirm ada@example.com');
    });

    it('reports each failing message once, without the values it was given', () => {
      const translate = translator.bind('en-XA', 'mail');

      translate('verificationMessage', { address: 'ada@example.com' });
      translate('verificationMessage', { address: 'eve@example.com' });
      translate('verificationNotice', { hours: 24 });

      expect(reported).toHaveBeenCalledTimes(2);
      expect(summaries()).toContain('en-XA mail.verificationMessage');
      expect(summaries()).not.toContain('example.com');
    });

    it('tells a message the locale lacks from one it cannot format', () => {
      translator.format('en-XA', 'alerts', 'unnamedApp');
      translator.format('en-XA', 'mail', 'verificationNotice', { hours: 24 });

      const [[lacking], [broken]] = reported.mock.calls;
      expect(lacking).toMatchObject({ message: 'en-XA alerts.unnamedApp' });
      expect(lacking.error).toBeInstanceOf(MissingMessageError);
      expect(broken).toMatchObject({
        message: 'en-XA mail.verificationNotice',
      });
      expect(broken.error).not.toBeInstanceOf(MissingMessageError);
    });

    it('reads an empty translation as a message the locale lacks', () => {
      expect(translator.format('en-XA', 'mail', 'verificationHeading')).toBe(
        'Confirm your email',
      );
      expect(reported.mock.calls[0][0].error).toBeInstanceOf(
        MissingMessageError,
      );
    });

    it('reports to whoever listens last', () => {
      const later = jest.fn<void, [MessageFailure]>();

      translator.reportTo(later).format('en-XA', 'alerts', 'unnamedApp');

      expect(later).toHaveBeenCalledTimes(1);
      expect(reported).not.toHaveBeenCalled();
    });
  });

  describe('when English itself cannot word a message', () => {
    it('names the key of a message no catalog holds', () => {
      const unknown = () =>
        translator.format('en-XA', 'alerts', 'nope' as 'unnamedApp');

      expect(unknown).toThrow(MissingMessageError);
      expect(unknown).toThrow('alerts.nope');
    });

    it('refuses a message with a value missing', () => {
      const partial = { app: 'Calm' } as typeof ranking;

      expect(() =>
        translator.format('en', 'alerts', 'rankFirst', partial),
      ).toThrow('keyword');
    });
  });
});

describe('a Translator outside a module', () => {
  let warned: jest.SpyInstance;
  let logged: jest.SpyInstance;

  beforeEach(() => {
    warned = jest.spyOn(console, 'warn').mockImplementation();
    logged = jest.spyOn(console, 'error').mockImplementation();
  });

  afterEach(() => {
    warned.mockRestore();
    logged.mockRestore();
  });

  it('warns about a message a locale leaves in English', () => {
    new Translator().format('en-XA', 'alerts', 'unnamedApp');

    expect(warned).toHaveBeenCalledWith(
      expect.stringContaining('en-XA alerts.unnamedApp'),
    );
    expect(logged).not.toHaveBeenCalled();
  });

  it('logs a translation it cannot format as an error', () => {
    new Translator().format('en-XA', 'mail', 'verificationNotice', {
      hours: 24,
    });

    expect(logged).toHaveBeenCalledWith(
      expect.stringContaining('en-XA mail.verificationNotice'),
    );
    expect(warned).not.toHaveBeenCalled();
  });
});

describe('the Translator a module provides', () => {
  const capture = jest.fn();
  let warned: jest.SpyInstance;
  let logged: jest.SpyInstance;
  let provided: Translator;

  beforeEach(async () => {
    capture.mockClear();
    warned = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    logged = jest.spyOn(Logger.prototype, 'error').mockImplementation();
    const module = await Test.createTestingModule({
      imports: [I18nModule, ObservabilityModule],
    })
      .overrideProvider(ErrorTracking)
      .useValue({ capture })
      .compile();
    provided = module.get(Translator);
  });

  afterEach(() => {
    warned.mockRestore();
    logged.mockRestore();
  });

  it('is the one translator the code outside a module words with', () => {
    expect(provided).toBe(sharedTranslator);
  });

  it('only notes a message a locale leaves in English', () => {
    provided.format('en-XA', 'alerts', 'unnamedApp');

    expect(warned).toHaveBeenCalledTimes(1);
    expect(warned).toHaveBeenCalledWith(
      expect.stringContaining('en-XA alerts.unnamedApp'),
    );
    expect(logged).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it('logs and tracks a translation it cannot format', () => {
    provided.format('en-XA', 'mail', 'verificationMessage', {
      address: 'ada@example.com',
    });

    expect(logged).toHaveBeenCalledTimes(1);
    expect(logged).toHaveBeenCalledWith(
      'Worded in English because en-XA mail.verificationMessage failed',
      expect.any(Error),
    );
    expect(capture).toHaveBeenCalledTimes(1);
    expect(capture).toHaveBeenCalledWith(expect.anything(), {
      tags: { message: 'en-XA mail.verificationMessage' },
    });
    expect(warned).not.toHaveBeenCalled();
  });
});
