import {
  DRY_RUN_USAGE,
  DryRunUsageError,
  parseDraftFile,
  parseDryRunCommand,
} from './actions-dry-run-command';

const CLOCK = () => new Date('2026-12-08T12:00:00Z');

describe('parseDryRunCommand', () => {
  it('reads the workspace alone', () => {
    expect(parseDryRunCommand(['--workspace', 'ws_1'], CLOCK)).toEqual({
      workspaceId: 'ws_1',
      appId: null,
      draft: null,
      now: CLOCK(),
    });
  });

  it('reads every flag', () => {
    expect(
      parseDryRunCommand(
        [
          '--workspace',
          'ws_1',
          '--app',
          'app_1',
          '--draft',
          'draft.json',
          '--country',
          'GB',
          '--now',
          '2026-12-01T00:00:00Z',
        ],
        CLOCK,
      ),
    ).toEqual({
      workspaceId: 'ws_1',
      appId: 'app_1',
      draft: { file: 'draft.json', country: 'gb' },
      now: new Date('2026-12-01T00:00:00Z'),
    });
  });

  it('requires the workspace', () => {
    expect(() => parseDryRunCommand(['--app', 'app_1'], CLOCK)).toThrow(
      '--workspace is required',
    );
  });

  it('refuses a draft without an app', () => {
    expect(() =>
      parseDryRunCommand(
        ['--workspace', 'ws_1', '--draft', 'd.json', '--country', 'us'],
        CLOCK,
      ),
    ).toThrow('--draft needs --app');
  });

  it('refuses a draft without a country', () => {
    expect(() =>
      parseDryRunCommand(
        ['--workspace', 'ws_1', '--app', 'app_1', '--draft', 'd.json'],
        CLOCK,
      ),
    ).toThrow('--draft and --country go together');
  });

  it('refuses an unknown flag with the usage text', () => {
    expect(() =>
      parseDryRunCommand(['--workspace', 'ws_1', '--write', 'yes'], CLOCK),
    ).toThrow(`unknown argument --write\n${DRY_RUN_USAGE}`);
  });

  it('refuses a flag without a value', () => {
    expect(() =>
      parseDryRunCommand(['--workspace', 'ws_1', '--app'], CLOCK),
    ).toThrow('--app needs a value');
  });

  it('refuses an empty value', () => {
    expect(() =>
      parseDryRunCommand(
        [
          '--workspace',
          'ws_1',
          '--app',
          '',
          '--draft',
          'd.json',
          '--country',
          'us',
        ],
        CLOCK,
      ),
    ).toThrow('--app needs a value');
  });

  it('refuses a date it cannot read', () => {
    expect(() =>
      parseDryRunCommand(['--workspace', 'ws_1', '--now', 'today'], CLOCK),
    ).toThrow('--now today is not a date');
  });
});

describe('parseDraftFile', () => {
  it('reads the listing texts', () => {
    expect(
      parseDraftFile('{"title":"Snap","shortDescription":"Quick filters"}'),
    ).toEqual({ title: 'Snap', shortDescription: 'Quick filters' });
  });

  it('refuses an unknown key', () => {
    expect(() => parseDraftFile('{"title":"Snap","icon":"x.png"}')).toThrow(
      'the draft file holds icon',
    );
  });

  it('refuses a value that is not text', () => {
    expect(() => parseDraftFile('{"title":3}')).toThrow(
      'title in the draft file must be text',
    );
  });

  it('refuses a file that is not JSON with the parser problem and the usage text', () => {
    const parse = () => parseDraftFile('{"title":');
    expect(parse).toThrow(DryRunUsageError);
    expect(parse).toThrow(/^the draft file is not JSON: .+\nusage: /);
  });

  it('reads a file saved with a byte order mark', () => {
    expect(parseDraftFile('\uFEFF{"title":"Train Tickets"}')).toEqual({
      title: 'Train Tickets',
    });
  });

  it.each(['', ' \n'])('names an empty file', (json) => {
    const parse = () => parseDraftFile(json);
    expect(parse).toThrow(DryRunUsageError);
    expect(parse).toThrow(/^the draft file is empty\nusage: /);
  });

  it('refuses a file that is not one object', () => {
    expect(() => parseDraftFile('["title"]')).toThrow(
      'the draft file must hold one JSON object',
    );
  });
});
