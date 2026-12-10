import { collapseThemes, ThemeCandidate } from './theme-collapse';

const candidate = (
  theme: string,
  reviewIds: string[],
  held = false,
): ThemeCandidate => ({ theme, reviewIds, held });

const themesOf = (candidates: readonly ThemeCandidate[]): string[] =>
  collapseThemes(candidates).map((entry) => entry.theme);

describe('collapseThemes', () => {
  it('keeps the longer phrase of two that name the same reviews', () => {
    expect(
      themesOf([
        candidate('crashes', ['r1', 'r2', 'r3']),
        candidate('crashes on launch', ['r1', 'r2', 'r3']),
        candidate('launch', ['r1', 'r2', 'r3']),
      ]),
    ).toEqual(['crashes on launch']);
  });

  it('lets a longer phrase in fewer reviews beat its broader word', () => {
    expect(
      themesOf([
        candidate('crashes', ['r1', 'r2', 'r3', 'r4']),
        candidate('crashes on launch', ['r1', 'r2', 'r3']),
      ]),
    ).toEqual(['crashes on launch']);
  });

  it('drops a broad word two different complaints share and keeps both', () => {
    expect(
      themesOf([
        candidate('update', ['r1', 'r2', 'r3', 'r4', 'r5', 'r6']),
        candidate('update broke login', ['r1', 'r2', 'r3']),
        candidate('update drains battery', ['r4', 'r5', 'r6']),
      ]),
    ).toEqual(['update broke login', 'update drains battery']);
  });

  it('keeps the theme an open action names over a longer one', () => {
    expect(
      themesOf([
        candidate('crashes on launch', ['r1', 'r2', 'r3']),
        candidate('crashes', ['r1', 'r2', 'r3'], true),
      ]),
    ).toEqual(['crashes']);
  });

  it('never lets a stored theme stand for a different complaint', () => {
    const both = ['r1', 'r2', 'r3', 'r4', 'r5'];
    const loginOnly = ['r6', 'r7', 'r8', 'r9', 'r10'];

    expect(
      themesOf([
        candidate('crashes', both, true),
        candidate('login broken', [...both, ...loginOnly]),
      ]),
    ).toEqual(['login broken']);
  });

  it('keeps two themes whose reviews only overlap', () => {
    expect(
      themesOf([
        candidate('sync fails', ['r1', 'r2', 'r3']),
        candidate('login broken', ['r3', 'r4', 'r5']),
      ]),
    ).toEqual(['login broken', 'sync fails']);
  });

  it('answers nothing for no candidates', () => {
    expect(collapseThemes([])).toEqual([]);
  });
});
