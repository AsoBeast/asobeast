import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { KEYWORD_TURN_ROUTES } from '@asobeast/shared';

const SOURCE_ROOT = join(__dirname, '..');
const CONTROLLER = /@Controller\('([^']*)'\)/;
const MARKED_ROUTE =
  /@(Get|Post|Put|Patch|Delete)\((?:'([^']*)')?\)(?:(?!@(?:Get|Post|Put|Patch|Delete)\()[\s\S])*?@LoadsKeywords\(/g;

const controllerSources = (): string[] =>
  readdirSync(SOURCE_ROOT, { recursive: true, encoding: 'utf8' })
    .filter((path) => path.endsWith('.controller.ts'))
    .map((path) => readFileSync(join(SOURCE_ROOT, path), 'utf8'));

function markedRoutes(source: string): string[] {
  const prefix = CONTROLLER.exec(source)?.[1] ?? '';
  return [...source.matchAll(MARKED_ROUTE)].map(
    ([, method, path = '']) =>
      `${method.toUpperCase()} ${[prefix, path].filter(Boolean).join('/')}`,
  );
}

describe('KEYWORD_TURN_ROUTES', () => {
  it('names every route that waits for a turn and no other', () => {
    const sources = controllerSources();
    const marks = sources.join('').match(/@LoadsKeywords\(/g) ?? [];
    const marked = sources.flatMap(markedRoutes);

    expect(marked).toHaveLength(marks.length);
    expect(marked.sort()).toEqual([...KEYWORD_TURN_ROUTES].sort());
  });
});
