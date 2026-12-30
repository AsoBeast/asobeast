import type { KeywordTurns } from './keyword-turns.service';

export const freeTurns = () => {
  const during = jest.fn((_appId: string, load: () => Promise<unknown>) =>
    load(),
  );
  return { during, turns: { during } as unknown as KeywordTurns };
};
