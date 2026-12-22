import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import ts from 'typescript';

const SOURCE_ROOT = join(__dirname, '..', '..');
const LEVELS = new Set(['log', 'warn', 'error', 'fatal', 'debug', 'verbose']);
const TEXT_HELPERS = new Set([
  'String',
  'messageOf',
  'reasonOf',
  'reason',
  'failureSummary',
]);
const OWN_WORDED_ERRORS: Record<string, number> = {
  'auth/signup-watch.ts': 1,
  'common/all-exceptions.filter.ts': 5,
  'competitors/competitor-suggestions.service.ts': 1,
  'i18n/i18n.module.ts': 1,
  'jobs/alert-deadline.ts': 1,
  'jobs/store-queue.worker.ts': 1,
  'keyword-discovery/discovery-tracker.service.ts': 1,
  'redis/redis-outage-log.ts': 1,
  'store-connect/asc-review-reply-sync.service.ts': 1,
  'store-connect/store-report-requester.ts': 1,
  'store-providers/result-plausibility.ts': 1,
};

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    const isSource =
      /\.tsx?$/.test(entry.name) && !/\.(spec|fixture)\.tsx?$/.test(entry.name);
    return isSource ? [path] : [];
  });
}

function isLogCall(node: ts.Node): node is ts.CallExpression {
  return (
    ts.isCallExpression(node) &&
    ts.isPropertyAccessExpression(node.expression) &&
    LEVELS.has(node.expression.name.text) &&
    /(?:^|\.)logger$/.test(node.expression.expression.getText())
  );
}

function holdsErrorText(node: ts.Node): boolean {
  const isErrorText =
    (ts.isPropertyAccessExpression(node) && node.name.text === 'message') ||
    (ts.isCallExpression(node) && TEXT_HELPERS.has(node.expression.getText()));
  return isErrorText || (ts.forEachChild(node, holdsErrorText) ?? false);
}

function errorTextsIn(source: string): number {
  let found = 0;
  const visit = (node: ts.Node): void => {
    if (isLogCall(node) && node.arguments.some(holdsErrorText)) found += 1;
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('source.ts', source, ts.ScriptTarget.Latest, true));
  return found;
}

describe('log messages', () => {
  it('pass a caught error to the logger instead of its text', () => {
    const found = sourceFiles(SOURCE_ROOT)
      .map((path): [string, number] => [
        relative(SOURCE_ROOT, path),
        errorTextsIn(readFileSync(path, 'utf8')),
      ])
      .filter(([, count]) => count > 0);

    expect(Object.fromEntries(found)).toEqual(OWN_WORDED_ERRORS);
  });

  it.each([
    ['its message', 'this.logger.warn(`failed: ${error.message}`)'],
    ['a cast message', 'logger.warn(`failed: ${(error as Error).message}`)'],
    ['its string', 'this.logger.error(`failed: ${String(error)}`)'],
    ['a helper', 'this.logger.error(`failed: ${reasonOf(error)}`)'],
    ['a bare message', 'this.logger.error(error.message, error)'],
  ])('names a call that logs %s', (_name, source) => {
    expect(errorTextsIn(source)).toBe(1);
  });

  it.each([
    ['an error argument', 'this.logger.warn(`app ${id} failed`, error)'],
    ['a stored text', 'store({ failure: error.message })'],
  ])('accepts %s', (_name, source) => {
    expect(errorTextsIn(source)).toBe(0);
  });
});
