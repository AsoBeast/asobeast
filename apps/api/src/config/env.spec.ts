import { DEFAULT_OCR_LANGUAGES } from '../screenshots/ocr-languages';
import { validateEnv } from './env';

describe('validateEnv', () => {
  it.each(['true', 'false', true, false])(
    'rejects the removed AUTH_ENABLED value %p',
    (value) => {
      expect(() =>
        validateEnv({ AUTH_ENABLED: value, AUTH_SECRET: 'a'.repeat(32) }),
      ).toThrow('AUTH_ENABLED is no longer supported');
    },
  );

  it('requires AUTH_SECRET', () => {
    expect(() => validateEnv({})).toThrow();
  });

  it('rejects a 31 character AUTH_SECRET', () => {
    expect(() => validateEnv({ AUTH_SECRET: 'a'.repeat(31) })).toThrow(
      'AUTH_SECRET must be at least 32 characters',
    );
  });

  it('accepts a 32 character AUTH_SECRET', () => {
    expect(
      validateEnv({ AUTH_SECRET: 'a'.repeat(32) }).AUTH_SECRET,
    ).toHaveLength(32);
  });
});

describe('PSEUDO_LOCALE', () => {
  const pseudoLocale = (value?: string) =>
    validateEnv({ AUTH_SECRET: 'a'.repeat(32), PSEUDO_LOCALE: value })
      .PSEUDO_LOCALE;

  it.each(['true', 'false'])('accepts %s', (value) => {
    expect(pseudoLocale(value)).toBe(value);
  });

  it.each([undefined, '', '  '])('reads %j as not set', (value) => {
    expect(pseudoLocale(value)).toBeUndefined();
  });

  it('refuses a value that is neither true nor false', () => {
    expect(() => pseudoLocale('yes')).toThrow();
  });
});

describe('NODE_ENV', () => {
  it('defaults to development', () => {
    expect(validateEnv({ AUTH_SECRET: 'a'.repeat(32) }).NODE_ENV).toBe(
      'development',
    );
  });

  it.each(['development', 'test'])('accepts %s', (value) => {
    expect(
      validateEnv({ AUTH_SECRET: 'a'.repeat(32), NODE_ENV: value }).NODE_ENV,
    ).toBe(value);
  });

  it('accepts production alongside a safe production configuration', () => {
    expect(
      validateEnv({
        AUTH_SECRET: 'a'.repeat(32),
        NODE_ENV: 'production',
        AUTH_COOKIE_SECURE: 'true',
      }).NODE_ENV,
    ).toBe('production');
  });

  it('rejects an unknown environment', () => {
    expect(() =>
      validateEnv({ AUTH_SECRET: 'a'.repeat(32), NODE_ENV: 'staging' }),
    ).toThrow();
  });
});

describe('AI_CALLS_PER_MONTH', () => {
  const withCap = (value: string) =>
    validateEnv({ AUTH_SECRET: 'a'.repeat(32), AI_CALLS_PER_MONTH: value });

  it('leaves ai calls unlimited when AI_CALLS_PER_MONTH is blank', () => {
    expect(withCap('  ').AI_CALLS_PER_MONTH).toBeNull();
  });

  it('leaves ai calls unlimited when AI_CALLS_PER_MONTH is unset', () => {
    expect(
      validateEnv({ AUTH_SECRET: 'a'.repeat(32) }).AI_CALLS_PER_MONTH,
    ).toBeNull();
  });

  it('reads a whole number of ai calls', () => {
    expect(withCap('50').AI_CALLS_PER_MONTH).toBe(50);
    expect(withCap('0').AI_CALLS_PER_MONTH).toBe(0);
  });

  it('reads a numeric cap rather than treating it as unlimited', () => {
    expect(
      validateEnv({ AUTH_SECRET: 'a'.repeat(32), AI_CALLS_PER_MONTH: 5 })
        .AI_CALLS_PER_MONTH,
    ).toBe(5);
  });

  it.each(['-1', 'abc', '2.5'])('refuses an ai call cap of %s', (value) => {
    expect(() => withCap(value)).toThrow();
  });
});

describe('REQUEST_STATEMENT_TIMEOUT_MS', () => {
  const withLimit = (value: string | undefined) =>
    validateEnv({
      AUTH_SECRET: 'a'.repeat(32),
      REQUEST_STATEMENT_TIMEOUT_MS: value,
    }).REQUEST_STATEMENT_TIMEOUT_MS;

  it.each([undefined, '', '  '])(
    'limits a request statement to 20 seconds when unset (%p)',
    (value) => {
      expect(withLimit(value)).toBe(20_000);
    },
  );

  it('reads a limit, and 0 to turn it off', () => {
    expect(withLimit('30000')).toBe(30_000);
    expect(withLimit('0')).toBe(0);
    expect(withLimit('2147483647')).toBe(2_147_483_647);
  });

  it.each(['-1', 'abc', '1.5', '2147483648'])(
    'refuses a limit of %s',
    (value) => {
      expect(() => withLimit(value)).toThrow();
    },
  );
});

describe('BACKGROUND_STATEMENT_TIMEOUT_MS', () => {
  const withLimit = (value: string | undefined) =>
    validateEnv({
      AUTH_SECRET: 'a'.repeat(32),
      BACKGROUND_STATEMENT_TIMEOUT_MS: value,
    }).BACKGROUND_STATEMENT_TIMEOUT_MS;

  it.each([undefined, '', '  '])(
    'limits a background statement to five minutes when unset (%p)',
    (value) => {
      expect(withLimit(value)).toBe(300_000);
    },
  );

  it('reads a limit, and 0 to turn it off', () => {
    expect(withLimit('600000')).toBe(600_000);
    expect(withLimit('0')).toBe(0);
  });

  it.each(['-1', 'abc', '1.5', '2147483648'])(
    'refuses a limit of %s',
    (value) => {
      expect(() => withLimit(value)).toThrow();
    },
  );
});

describe('DATABASE_POOL_MAX', () => {
  const withPool = (value: string | undefined) =>
    validateEnv({
      AUTH_SECRET: 'a'.repeat(32),
      DATABASE_POOL_MAX: value,
    }).DATABASE_POOL_MAX;

  it.each([undefined, '', '  '])(
    'opens at most ten connections when unset (%p)',
    (value) => {
      expect(withPool(value)).toBe(10);
    },
  );

  it('reads a size, down to two connections', () => {
    expect(withPool('25')).toBe(25);
    expect(withPool('2')).toBe(2);
  });

  it.each(['0', '1', '-5', 'abc', '10.5'])('refuses a size of %s', (value) => {
    expect(() => withPool(value)).toThrow();
  });
});

describe('AI_MAX_OUTPUT_TOKENS', () => {
  const withCeiling = (value: string) =>
    validateEnv({ AUTH_SECRET: 'a'.repeat(32), AI_MAX_OUTPUT_TOKENS: value });

  it.each([undefined, '', '  '])(
    'gives a reasoning model 16384 output tokens when unset (%p)',
    (value) => {
      expect(
        validateEnv({
          AUTH_SECRET: 'a'.repeat(32),
          AI_MAX_OUTPUT_TOKENS: value,
        }).AI_MAX_OUTPUT_TOKENS,
      ).toBe(16_384);
    },
  );

  it('reads a lower ceiling for a provider with a smaller output limit', () => {
    expect(withCeiling('4096').AI_MAX_OUTPUT_TOKENS).toBe(4096);
  });

  it.each(['512', '0', 'abc', '2048.5'])('refuses a ceiling of %s', (value) => {
    expect(() => withCeiling(value)).toThrow();
  });
});

describe('OPENAI_BASE_URL', () => {
  const withAddress = (value: string) =>
    validateEnv({ AUTH_SECRET: 'a'.repeat(32), OPENAI_BASE_URL: value });

  it('is unset by default', () => {
    const parsed = validateEnv({ AUTH_SECRET: 'a'.repeat(32) });
    expect(parsed.OPENAI_BASE_URL).toBeUndefined();
    expect(parsed.AI_MODEL_FROM_ENV).toBe(false);
  });

  it('tracks whether AI_MODEL was explicitly set in env', () => {
    expect(
      validateEnv({ AUTH_SECRET: 'a'.repeat(32), AI_MODEL: '   ' })
        .AI_MODEL_FROM_ENV,
    ).toBe(false);
    expect(
      validateEnv({ AUTH_SECRET: 'a'.repeat(32), AI_MODEL: 'gpt-4o' })
        .AI_MODEL_FROM_ENV,
    ).toBe(true);
  });

  it('treats a blank value as unset', () => {
    expect(withAddress('   ').OPENAI_BASE_URL).toBeUndefined();
  });

  it('trims the address', () => {
    expect(
      withAddress('  https://openrouter.ai/api/v1  ').OPENAI_BASE_URL,
    ).toBe('https://openrouter.ai/api/v1');
  });

  it.each([
    'https://openrouter.ai/api/v1',
    'http://localhost:11434/v1',
    'http://host.docker.internal:11434/v1',
    'https://my-resource.openai.azure.com/openai/v1/',
    'https://eu.api.openai.com/v1',
    'https://gateway.example.com/openai/v1?api-version=preview',
  ])('accepts %s', (value) => {
    expect(withAddress(value).OPENAI_BASE_URL).toBe(value);
  });

  it.each([
    'openrouter.ai/api/v1',
    'ftp://example.com/v1',
    'file:///etc/hosts',
    'not a url',
  ])('refuses %s', (value) => {
    expect(() => withAddress(value)).toThrow(
      'OPENAI_BASE_URL must be the http or https address',
    );
  });

  it.each([
    'https://user:secret@gateway.example.com/v1',
    'https://user@gateway.example.com/v1',
  ])('refuses credentials in %s', (value) => {
    expect(() => withAddress(value)).toThrow(
      'OPENAI_BASE_URL must not carry a user name or password',
    );
  });

  it.each([
    'https://gateway.example.com/v1#note',
    'https://gateway.example.com/v1?api-version=preview#',
  ])('refuses a fragment in %s', (value) => {
    expect(() => withAddress(value)).toThrow(
      'OPENAI_BASE_URL must not carry a fragment',
    );
  });
});

describe('APP_STORE_PAGE_PROXY', () => {
  const withAddress = (value: string) =>
    validateEnv({ AUTH_SECRET: 'a'.repeat(32), APP_STORE_PAGE_PROXY: value });

  it('is unset by default', () => {
    expect(
      validateEnv({ AUTH_SECRET: 'a'.repeat(32) }).APP_STORE_PAGE_PROXY,
    ).toBeUndefined();
  });

  it('treats a blank value as unset', () => {
    expect(withAddress('   ').APP_STORE_PAGE_PROXY).toBeUndefined();
  });

  it('trims the address', () => {
    expect(withAddress('  http://127.0.0.1:8080  ').APP_STORE_PAGE_PROXY).toBe(
      'http://127.0.0.1:8080',
    );
  });

  it.each([
    'http://127.0.0.1:8080',
    'https://proxy.example:8443',
    'http://user:secret@proxy.example:8080',
  ])('accepts %s', (value) => {
    expect(withAddress(value).APP_STORE_PAGE_PROXY).toBe(value);
  });

  it.each(['proxy.example:8080', 'socks5://127.0.0.1:1080', 'not a url'])(
    'refuses %s',
    (value) => {
      expect(() => withAddress(value)).toThrow(
        'APP_STORE_PAGE_PROXY must be the http or https address of a proxy',
      );
    },
  );

  it('refuses malformed percent-encoding in credentials', () => {
    expect(() => withAddress('http://user:%ZZ@proxy.example:8080')).toThrow(
      'APP_STORE_PAGE_PROXY must have a valid percent-encoded user name or password',
    );
  });

  it('refuses a password without a user name', () => {
    expect(() => withAddress('http://:secret@proxy.example:8080')).toThrow(
      'APP_STORE_PAGE_PROXY must carry a user name when it carries a password',
    );
  });

  it('accepts a user name without a password', () => {
    expect(
      withAddress('http://token@proxy.example:8080').APP_STORE_PAGE_PROXY,
    ).toBe('http://token@proxy.example:8080');
  });

  it('refuses the proxy pool provider', () => {
    expect(() =>
      validateEnv({
        AUTH_SECRET: 'a'.repeat(32),
        PROXY_PROVIDER: 'webshare',
        PROXY_API_KEY: 'key',
        APP_STORE_PAGE_PROXY: 'http://127.0.0.1:8080',
      }),
    ).toThrow(
      'APP_STORE_PAGE_PROXY cannot be used while PROXY_PROVIDER is webshare',
    );
  });
});

describe('the screenshot ocr variables', () => {
  const secret = { AUTH_SECRET: 'a'.repeat(32) };

  it('reads on by default with every bundled language', () => {
    const env = validateEnv(secret);

    expect(env.SCREENSHOT_OCR).toBe(true);
    expect(env.SCREENSHOT_OCR_LANGUAGES).toEqual(DEFAULT_OCR_LANGUAGES);
  });

  it('switches off and narrows the languages', () => {
    const env = validateEnv({
      ...secret,
      SCREENSHOT_OCR: 'false',
      SCREENSHOT_OCR_LANGUAGES: ' eng , jpn ',
    });

    expect(env.SCREENSHOT_OCR).toBe(false);
    expect(env.SCREENSHOT_OCR_LANGUAGES).toEqual(['eng', 'jpn']);
  });

  it('reads polish by default and accepts it in a narrowed list', () => {
    expect(validateEnv(secret).SCREENSHOT_OCR_LANGUAGES).toContain('pol');
    expect(
      validateEnv({ ...secret, SCREENSHOT_OCR_LANGUAGES: 'eng,pol' })
        .SCREENSHOT_OCR_LANGUAGES,
    ).toEqual(['eng', 'pol']);
  });

  it.each(['klingon', 'eng,klingon', ',', 'eng,xx'])(
    'refuses to boot on the languages %j',
    (value) => {
      expect(() =>
        validateEnv({ ...secret, SCREENSHOT_OCR_LANGUAGES: value }),
      ).toThrow();
    },
  );
});

describe('the cron variables', () => {
  const safe = { AUTH_SECRET: 'a'.repeat(32) };

  it.each([
    'CRON_DAILY',
    'CRON_SCORING',
    'CRON_PROXY_SYNC',
    'CRON_STORE_CANARY',
    'CRON_STORE_STATUS',
    'CRON_RETENTION',
    'CRON_DIGEST',
    'CRON_AUDIT',
    'CRON_LOCALIZATION_SWEEP',
    'CRON_DISCOVERY',
    'CRON_STORE_INDEX',
    'CRON_BILLING_RECONCILE',
    'CRON_TRIAL_NOTICES',
    'CRON_APPLE_POPULARITY',
  ])('refuses to boot on a malformed %s', (name) => {
    expect(() => validateEnv({ ...safe, [name]: '61 * * * *' })).toThrow(name);
  });

  it('accepts every default schedule', () => {
    expect(validateEnv(safe).CRON_DAILY).toBe('0 3 * * *');
    expect(validateEnv(safe).CRON_LOCALIZATION_SWEEP).toBe('0 7 * * 1');
    expect(validateEnv(safe).CRON_DISCOVERY).toBe('30 7 * * 1');
    expect(validateEnv(safe).CRON_STORE_INDEX).toBe('30 0 * * *');
  });

  it.each([
    'CRON_STORE_CANARY',
    'CRON_STORE_STATUS',
    'CRON_LOCALIZATION_SWEEP',
    'CRON_DISCOVERY',
    'CRON_STORE_INDEX',
  ])('still accepts an empty %s, which removes its schedule', (name) => {
    expect(validateEnv({ ...safe, [name]: '' })[name]).toBe('');
  });
});

describe('STORE_CONNECT_ENCRYPTION_KEY', () => {
  const base = { AUTH_SECRET: 'a'.repeat(32) };
  const key = (bytes: number) => Buffer.alloc(bytes, 7).toString('base64');

  it('is optional and unset by default', () => {
    expect(validateEnv(base).STORE_CONNECT_ENCRYPTION_KEY).toBeUndefined();
  });

  it('accepts 32 bytes of base64 and trims it', () => {
    expect(
      validateEnv({ ...base, STORE_CONNECT_ENCRYPTION_KEY: ` ${key(32)} ` })
        .STORE_CONNECT_ENCRYPTION_KEY,
    ).toBe(key(32));
  });

  it('treats an empty value as unset', () => {
    expect(
      validateEnv({ ...base, STORE_CONNECT_ENCRYPTION_KEY: '' })
        .STORE_CONNECT_ENCRYPTION_KEY,
    ).toBeUndefined();
  });

  it('refuses to boot with a key of the wrong size', () => {
    expect(() =>
      validateEnv({ ...base, STORE_CONNECT_ENCRYPTION_KEY: key(16) }),
    ).toThrow('STORE_CONNECT_ENCRYPTION_KEY must be 32 random bytes');
  });

  it('refuses to boot with a previous key and no current one', () => {
    expect(() =>
      validateEnv({ ...base, STORE_CONNECT_ENCRYPTION_KEY_PREVIOUS: key(32) }),
    ).toThrow('STORE_CONNECT_ENCRYPTION_KEY_PREVIOUS is set without');
  });
});

describe('GOOGLE_PLAY_OAUTH_PUBLISHED', () => {
  const published = (value?: string) =>
    validateEnv({
      AUTH_SECRET: 'a'.repeat(32),
      GOOGLE_PLAY_OAUTH_PUBLISHED: value,
    }).GOOGLE_PLAY_OAUTH_PUBLISHED;

  it('trusts a configured consent screen to be published by default', () => {
    expect(published()).toBe(true);
  });

  it('reads false for a consent screen still in testing', () => {
    expect(published('false')).toBe(false);
    expect(published('true')).toBe(true);
  });

  it('refuses anything but true or false', () => {
    expect(() => published('no')).toThrow();
  });
});

describe('CRON_STORE_REPORTS', () => {
  const base = { AUTH_SECRET: 'a'.repeat(32) };

  it('runs at 05:30 UTC by default', () => {
    expect(validateEnv(base).CRON_STORE_REPORTS).toBe('30 5 * * *');
  });

  it('refuses a value that is not a cron pattern', () => {
    expect(() =>
      validateEnv({ ...base, CRON_STORE_REPORTS: 'every day' }),
    ).toThrow();
  });
});

describe('RETENTION_SERP_DEEP_DAYS', () => {
  const base = { AUTH_SECRET: 'a'.repeat(32) };

  it('keeps search results below the top 10 for 30 days by default', () => {
    expect(validateEnv(base).RETENTION_SERP_DEEP_DAYS).toBe(30);
  });

  it.each([
    ['0', 0],
    ['7', 7],
  ])('accepts %s days', (value, expected) => {
    expect(
      validateEnv({ ...base, RETENTION_SERP_DEEP_DAYS: value })
        .RETENTION_SERP_DEEP_DAYS,
    ).toBe(expected);
  });

  it.each(['-1', 'abc'])('refuses %s', (value) => {
    expect(() =>
      validateEnv({ ...base, RETENTION_SERP_DEEP_DAYS: value }),
    ).toThrow();
  });
});

describe('RETENTION_STORE_REPORTS_DAYS', () => {
  const base = { AUTH_SECRET: 'a'.repeat(32) };

  it('keeps downloaded report files for 35 days by default', () => {
    expect(validateEnv(base).RETENTION_STORE_REPORTS_DAYS).toBe(35);
  });

  it('refuses a negative number of days', () => {
    expect(() =>
      validateEnv({ ...base, RETENTION_STORE_REPORTS_DAYS: '-1' }),
    ).toThrow();
  });
});

describe('WEB_PUBLIC_URL built from ASOBEAST_PORT', () => {
  const withOrigin = (origin: string) =>
    validateEnv({ AUTH_SECRET: 'a'.repeat(32), WEB_PUBLIC_URL: origin });

  it.each(['http://localhost:127.0.0.1:3999', 'http://localhost:0.0.0.0:3001'])(
    'names the unparsable origin before the ASOBEAST_PORT it may come from %s',
    (origin) => {
      expect(() => withOrigin(origin)).toThrow(
        'WEB_PUBLIC_URL is not an origin that parses. When WEB_PUBLIC_URL is not set, the Compose stacks build it from ASOBEAST_PORT',
      );
    },
  );

  it('keeps the default origin a port number builds', () => {
    expect(withOrigin('http://localhost:3999').WEB_PUBLIC_URL).toBe(
      'http://localhost:3999',
    );
  });

  it('keeps naming WEB_PUBLIC_URL for any other malformed origin', () => {
    expect(() => withOrigin('ftp://aso.example.com')).toThrow(
      'WEB_PUBLIC_URL must be the http or https origin',
    );
  });
});

describe('ALERT_DEADLINE_HOURS', () => {
  const hoursOf = (value?: string) =>
    validateEnv({ AUTH_SECRET: 'a'.repeat(32), ALERT_DEADLINE_HOURS: value })
      .ALERT_DEADLINE_HOURS;

  it.each([undefined, '', ' '])('keeps the deadline when it is %j', (value) =>
    expect(hoursOf(value)).toBe(4),
  );

  it.each([
    ['0', 0],
    ['0.5', 0.5],
    ['24', 24],
  ])('reads %s', (value, hours) => expect(hoursOf(value)).toBe(hours));

  it.each(['-1', '25', 'abc'])('refuses %s', (value) =>
    expect(() => hoursOf(value)).toThrow(),
  );
});
