import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SOURCE_ROOT = join(__dirname, '..');
const WHOLE_LIST_READ =
  /\b(?:listTracked|checkedComparison|trackedRows|keywordWindow|sparklineRows|trackedKeywordClasses|trackedListingVerdicts|loadSerpSnapshotDays|newestChecks|trackedLists|competitors\.discovery)\(/;

const BEHIND_A_MARKED_ROUTE = [
  'actions/action-preview.service.ts',
  'analytics/analytics.service.ts',
  'analytics/portfolio-history.service.ts',
  'analytics/portfolio-insights.service.ts',
  'analytics/portfolio.service.ts',
  'analytics/rankings-comparison.service.ts',
  'analytics/share-of-voice.service.ts',
  'audit/audit-context.loader.ts',
  'competitors/competitor-moves.service.ts',
  'competitors/competitors.controller.ts',
  'competitors/competitors.service.ts',
  'keywords/keywords.controller.ts',
  'keywords/keywords.service.ts',
  'keywords/listing-targets/listing-targets.service.ts',
  'metadata/coverage-preview.service.ts',
  'metadata/metadata.service.ts',
  'rankings/serp.service.ts',
];

const TAKES_ITS_OWN_TURN = [
  'actions/action-series.reader.ts',
  'competitors/competitor-suggestions.service.ts',
  'metadata/metadata-assistant.service.ts',
];

const BACKGROUND_WORK = [
  'actions/action-context.ts',
  'analytics/digest.service.ts',
];

const DEFINES_A_READ = [
  'analytics/analytics.support.ts',
  'analytics/portfolio-history.reads.ts',
  'competitors/competitor-recent-checks.ts',
  'keywords/keyword-classes.ts',
  'keywords/keyword-comparison.ts',
  'rankings/serp-snapshot-days.ts',
];

const isSource = (name: string): boolean =>
  name.endsWith('.ts') && !/\.(?:spec|fixture)\.ts$/.test(name);

const sourceFiles = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return isSource(entry.name) ? [path] : [];
  });

const readersOfAWholeList = (): string[] =>
  sourceFiles(SOURCE_ROOT)
    .filter((path) => WHOLE_LIST_READ.test(readFileSync(path, 'utf8')))
    .map((path) => relative(SOURCE_ROOT, path));

describe('reads of a whole keyword list', () => {
  it('are all reviewed: a new one takes a turn', () => {
    expect(readersOfAWholeList().sort()).toEqual(
      [
        ...BEHIND_A_MARKED_ROUTE,
        ...TAKES_ITS_OWN_TURN,
        ...BACKGROUND_WORK,
        ...DEFINES_A_READ,
      ].sort(),
    );
  });

  it.each(TAKES_ITS_OWN_TURN)('%s takes its turn around the read', (path) => {
    expect(readFileSync(join(SOURCE_ROOT, path), 'utf8')).toContain(
      'this.turns.during(',
    );
  });
});
