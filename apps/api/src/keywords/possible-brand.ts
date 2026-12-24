import { KeywordClass } from '@asobeast/shared';
import { SerpLeader } from '../scoring/score-signals';
import { BRAND_NAME_MAX_WORDS } from './brand-words';
import {
  LEADER_BRAND_RANKS,
  LEADER_IMITATOR_GROUPS,
  namesInAnyForm,
  publishesUnderWord,
  sharesLeaderName,
} from './leader-brands';
import {
  carriesKeyword,
  groupKey,
  holdsInARow,
  isDeveloperName,
  isOwnLeader,
  leadsTitle,
  OwnIdentity,
  packagedUnder,
  packageHolds,
  publishesAs,
} from './leader-words';

type Words = readonly string[];
type Leaders = readonly SerpLeader[];

const frontRivals = (leaders: Leaders, own: OwnIdentity): Leaders =>
  leaders
    .slice(0, LEADER_BRAND_RANKS)
    .filter((leader) => !isOwnLeader(leader, own));

const isListed = (words: Words, { listingWords = [] }: OwnIdentity): boolean =>
  holdsInARow(listingWords, words);

function keepsToItself(
  leader: SerpLeader,
  name: Words,
  leaders: Leaders,
  own: OwnIdentity,
): boolean {
  const others = leaders.filter(
    (other) =>
      !isOwnLeader(other, own) &&
      groupKey(other) !== groupKey(leader) &&
      carriesKeyword(other, name),
  );
  return new Set(others.map(groupKey)).size <= LEADER_IMITATOR_GROUPS;
}

const isKnownBy = (leader: SerpLeader, word: string): boolean =>
  (packagedUnder(leader, word) && leadsTitle(leader, [word])) ||
  publishesUnderWord(leader, [word]);

const holdsLeaderName = (
  words: Words,
  leaders: Leaders,
  own: OwnIdentity,
): boolean =>
  words.length > 1 &&
  words
    .filter((word) => !isListed([word], own))
    .some((word) =>
      frontRivals(leaders, own).some(
        (leader) =>
          isKnownBy(leader, word) &&
          keepsToItself(leader, [word], leaders, own),
      ),
    );

const isLeaderPhrase = (
  words: Words,
  leaders: Leaders,
  own: OwnIdentity,
): boolean =>
  words.length > 1 &&
  words.length <= BRAND_NAME_MAX_WORDS &&
  frontRivals(leaders, own).some(
    (leader) =>
      namesInAnyForm(leader, words) &&
      packageHolds(leader, words) &&
      keepsToItself(leader, words, leaders, own),
  ) &&
  !isListed(words, own);

const isLongerRivalName = (
  words: Words,
  leaders: Leaders,
  own: OwnIdentity,
): boolean =>
  words.length > 1 &&
  frontRivals(leaders, own).some(
    (leader) =>
      (isDeveloperName(leader, words) || publishesAs(leader, words)) &&
      keepsToItself(leader, words, leaders, own),
  ) &&
  !isListed(words, own);

export function asksOtherApp(
  words: Words,
  leaders: Leaders,
  own: OwnIdentity,
  keywordClass: KeywordClass,
): boolean {
  if (keywordClass === 'competitorBrand') return false;
  if (keywordClass === 'ownBrand') {
    return isLongerRivalName(words, leaders, own);
  }
  return [sharesLeaderName, holdsLeaderName, isLeaderPhrase].some((asks) =>
    asks(words, leaders, own),
  );
}
