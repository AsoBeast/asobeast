import { ListingDraftTexts } from '../../metadata/draft-coverage';
import { ActionContext } from '../action-context';
import {
  ActionPreview,
  detectActions,
  PreviewedAction,
} from '../action-preview';

export const DRY_RUN_USAGE =
  'usage: pnpm --filter api actions:dry-run --workspace <id> [--app <id>] [--draft <file.json> --country <cc>] [--now <iso>]';

const DRAFT_KEYS: readonly (keyof ListingDraftTexts)[] = [
  'title',
  'subtitle',
  'shortDescription',
  'keywordField',
  'description',
];

export interface DryRunCommand {
  workspaceId: string;
  appId: string | null;
  draft: { file: string; country: string } | null;
  now: Date;
}

export class DryRunUsageError extends Error {
  constructor(problem: string) {
    super(`${problem}\n${DRY_RUN_USAGE}`);
  }
}

const FLAGS = ['--workspace', '--app', '--draft', '--country', '--now'];

function flagValues(argv: readonly string[]): Map<string, string> {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) {
    const flag = argv[index];
    const value = argv[index + 1];
    if (!FLAGS.includes(flag)) {
      throw new DryRunUsageError(`unknown argument ${flag}`);
    }
    if (!value || value.startsWith('--')) {
      throw new DryRunUsageError(`${flag} needs a value`);
    }
    if (values.has(flag)) {
      throw new DryRunUsageError(`${flag} is given twice`);
    }
    values.set(flag, value);
  }
  return values;
}

function nowOf(value: string | undefined, clock: () => Date): Date {
  if (value === undefined) return clock();
  const now = new Date(value);
  if (Number.isNaN(now.getTime())) {
    throw new DryRunUsageError(`--now ${value} is not a date`);
  }
  return now;
}

export function parseDryRunCommand(
  argv: readonly string[],
  clock: () => Date = () => new Date(),
): DryRunCommand {
  const values = flagValues(argv);
  const workspaceId = values.get('--workspace');
  if (!workspaceId) throw new DryRunUsageError('--workspace is required');
  const appId = values.get('--app') ?? null;
  const file = values.get('--draft');
  const country = values.get('--country');
  if (file !== undefined && appId === null) {
    throw new DryRunUsageError('--draft needs --app');
  }
  if ((file === undefined) !== (country === undefined)) {
    throw new DryRunUsageError('--draft and --country go together');
  }
  return {
    workspaceId,
    appId,
    draft:
      file !== undefined && country !== undefined
        ? { file, country: country.toLowerCase() }
        : null,
    now: nowOf(values.get('--now'), clock),
  };
}

const isDraftKey = (key: string): key is keyof ListingDraftTexts =>
  (DRAFT_KEYS as readonly string[]).includes(key);

const BYTE_ORDER_MARK = '\uFEFF';

function draftJson(file: string): unknown {
  const json = file.startsWith(BYTE_ORDER_MARK) ? file.slice(1) : file;
  if (json.trim() === '') {
    throw new DryRunUsageError('the draft file is empty');
  }
  try {
    return JSON.parse(json);
  } catch (error) {
    throw new DryRunUsageError(
      `the draft file is not JSON: ${(error as SyntaxError).message}`,
    );
  }
}

export function parseDraftFile(json: string): ListingDraftTexts {
  const parsed = draftJson(json);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new DryRunUsageError('the draft file must hold one JSON object');
  }
  const draft: ListingDraftTexts = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!isDraftKey(key)) {
      throw new DryRunUsageError(
        `the draft file holds ${key}; use only ${DRAFT_KEYS.join(', ')}`,
      );
    }
    if (typeof value !== 'string') {
      throw new DryRunUsageError(`${key} in the draft file must be text`);
    }
    draft[key] = value;
  }
  return draft;
}

export interface DryRunDetections {
  workspaceId: string;
  now: string;
  apps: {
    appId: string;
    name: string | null;
    store: string;
    detections: PreviewedAction[];
  }[];
}

export function detectionsReport(
  workspaceId: string,
  context: ActionContext,
  now: Date,
): DryRunDetections {
  const detections = detectActions(context, now);
  return {
    workspaceId,
    now: now.toISOString(),
    apps: context.apps.map((app) => ({
      appId: app.id,
      name: app.name,
      store: app.store,
      detections: detections.filter((action) => action.appId === app.id),
    })),
  };
}

export interface DryRunPreview {
  workspaceId: string;
  now: string;
  appId: string;
  country: string;
  markets: string[];
  preview: ActionPreview;
  unchanged?: true;
}

export function previewReport(
  command: DryRunCommand & { appId: string; draft: { country: string } },
  markets: string[],
  preview: ActionPreview,
): DryRunPreview {
  const unchanged =
    preview.resolves.length === 0 &&
    preview.opens.length === 0 &&
    preview.held.length === 0;
  return {
    workspaceId: command.workspaceId,
    now: command.now.toISOString(),
    appId: command.appId,
    country: command.draft.country,
    markets,
    preview,
    ...(unchanged ? { unchanged: true as const } : {}),
  };
}
