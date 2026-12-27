import { SerpLeader } from '../scoring/score-signals';
import {
  developerWordsOf,
  leaderBrandWordsOf,
  titleWordsOf,
} from './brand-words';

const oncePerLeader = (read: (leader: SerpLeader) => readonly string[]) => {
  const known = new WeakMap<SerpLeader, readonly string[]>();
  return (leader: SerpLeader): readonly string[] => {
    const kept = known.get(leader);
    if (kept) return kept;
    const words = read(leader);
    known.set(leader, words);
    return words;
  };
};

export const leaderTitleWords = oncePerLeader(({ title }) =>
  titleWordsOf(title),
);

export const leaderNameWords = oncePerLeader(({ title }) =>
  leaderBrandWordsOf(title),
);

export const leaderDeveloperWords = oncePerLeader(({ developer }) =>
  developerWordsOf(developer),
);
