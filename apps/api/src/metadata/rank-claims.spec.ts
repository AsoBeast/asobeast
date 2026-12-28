import { rankClaimIssues } from './rank-claims';

const claimsIn = (text: string, title?: string) =>
  rankClaimIssues(text, title ? [title] : []).map(
    ({ offendingText }) => offendingText,
  );

describe('rankClaimIssues', () => {
  it('words the claim as an error', () => {
    expect(rankClaimIssues('Best Habit Tracker', [])).toEqual([
      {
        rule: 'policy-term',
        severity: 'error',
        message: 'App Review may reject "best" as a claim you cannot prove.',
        offendingText: 'best',
      },
    ]);
  });

  it.each([
    ['Best Habit Tracker: Streaks', ['best']],
    ['Habit Tracker - Top Planner', ['top']],
    ['The #1 habit planner', ['#1']],
    ['Number one for routines', ['number one']],
    ['Habit #  1 Tracker', ['#1']],
    ['No. 1 habit planner', ['no 1']],
    ['Best app, best price', ['best']],
    ['Best Friends Chat', []],
    ['Tank Top Designer', []],
    ['Count from number 1 to 10', []],
    ['Free habit planner', []],
    ['', []],
  ])('reads the claims of "%s"', (text, claims) => {
    expect(claimsIn(text)).toEqual(claims);
  });

  it.each([
    ['Best Fiends', 'Best Fiends - Match 3 Games'],
    ['Best Fiends: Puzzle', 'Best Fiends™ - Match 3 Games'],
    ['Meet the BEST FIENDS', 'Best Fiends: Match 3 Games'],
    ['Top Eleven: Football', 'Top Eleven Be a Soccer Manager'],
    ["World's Best Dad Jokes: Fun", 'World’s Best Dad Jokes'],
    ["World's Best Dad Jokes: Fun", 'World’s Best Dad Jokes Every Day'],
    ['#1 Timer: Focus', '#1 Timer: Pomodoro'],
    ['Top: To Do List', 'Top'],
    ['Desk: Desktop Notes', 'Desk'],
    ['Chat with best friends', 'Friends'],
    ['İstanbul Best Guide', 'İstanbul Best Guide'],
    ['Top İngilizce: Kelime', 'Top İngilizce Kelime Oyunu'],
    ['İSTANBUL BEST: Harita', 'İstanbul Best'],
    ['Café Best: Menu'.normalize('NFD'), 'Café Best'],
  ])('reads the name in "%s" of an app titled "%s"', (text, title) => {
    expect(claimsIn(text, title)).toEqual([]);
  });

  it.each([
    ['The best match game', 'Best Fiends - Match 3 Games', 'best'],
    ['Best Fiends: #1 Puzzle', 'Best Fiends', '#1'],
    ['Best Fiends: Best Puzzle', 'Best Fiends', 'best'],
    ['Match Puzzle: Best Games', 'Match Puzzle: Best Games', 'best'],
    ['抖音: Best Video', '抖音', 'best'],
    ['Auto Top Planner', 'To Top', 'top'],
    ['Number One Fitness', 'One', 'number one'],
    ['Formula #1', 'Formula 1', '#1'],
    ['Best #1', 'Best 1', '#1'],
    ['Top Number One', 'Top Number', 'number one'],
    ['Travel: Best Map', 'Travel Best Guide', 'best'],
    ['Travel - Best Map', 'Travel Best Guide', 'best'],
    ['Top: Eleven Drills', 'Top Eleven', 'top'],
    ['Best Fiendship Diary', 'Best Fiend', 'best'],
  ])('names the claim in "%s" of an app titled "%s"', (text, title, term) => {
    expect(claimsIn(text, title)).toEqual([term]);
  });
});
