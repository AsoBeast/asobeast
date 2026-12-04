import {
  APP_STORE_LOCALIZATION_IDS,
  type AppStoreLocalization,
  declaredLanguage,
  keywordFieldLocalizations,
  localizationLanguage,
  nativeLocalizations,
  readLocalizations,
} from '@asobeast/shared';
import {
  knowsLanguage,
  languageEvidence,
  type LanguageEvidence,
} from '../common/text-language';
import type { ConsoleListing } from './console-listing';
import { descriptionFingerprint } from './description-fingerprint';

export const DEFAULT_MIN_HITS = 6;
export const DEFAULT_OVER_PRIMARY = 2;
export const RIVAL_MAX_SCRIPT_SHARE = 0.05;
export const SCRIPT_LISTING_MIN_SHARE = 0.7;
export const UNLISTED_MIN_TOKENS = 50;
export const UNLISTED_MAX_ENGLISH_SHARE = 0.05;
export const SHARED_SCRIPT_LANGUAGES: ReadonlySet<string> = new Set([
  'ar',
  'hi',
]);

const ENGLISH = 'en';

export interface LocalizationProbe {
  localization: AppStoreLocalization;
  echoed: boolean;
}

export interface HomeListingText {
  home: string;
  description: string;
  declared: readonly string[];
}

export interface HomeDefaultProof extends HomeListingText {
  probes: readonly LocalizationProbe[];
  consoleListing: ConsoleListing | null;
}

const languageOf = (tag: AppStoreLocalization): string =>
  declaredLanguage(localizationLanguage(tag));

const primaryLanguage = (home: string): string | null => {
  const [primary] = readLocalizations(home);
  return primary === undefined ? null : languageOf(primary);
};

export function homeDefaultCandidates(home: string): AppStoreLocalization[] {
  const own = primaryLanguage(home);
  return readLocalizations(home)
    .slice(1)
    .filter((tag) => languageOf(tag) !== own);
}

type Contenders = ReadonlySet<string> | null;

const contendersOf = (
  home: string,
  declared: ReadonlySet<string>,
): Contenders =>
  declared.size === 0
    ? null
    : new Set([...readLocalizations(home).map(languageOf), ...declared]);

function bestWordLanguage(
  evidence: LanguageEvidence,
  rival: string,
  contenders: Contenders,
): string | null {
  const ranked = Object.entries(evidence.hits).sort((a, b) => b[1] - a[1]);
  const [first, second] = ranked.filter(
    ([language]) => contenders === null || contenders.has(language),
  );
  if (!first || first[1] < DEFAULT_MIN_HITS) return null;
  if (second && first[1] < DEFAULT_OVER_PRIMARY * second[1]) return null;
  const [top] = ranked;
  if (top[0] !== first[0] && top[1] >= DEFAULT_OVER_PRIMARY * first[1]) {
    return null;
  }
  return first[1] >= DEFAULT_OVER_PRIMARY * (evidence.hits[rival] ?? 0)
    ? first[0]
    : null;
}

const beatsRivalScript = (evidence: LanguageEvidence, rival: string): boolean =>
  (evidence.scriptShares[rival] ?? 0) <= RIVAL_MAX_SCRIPT_SHARE;

const dominates = (evidence: LanguageEvidence, script: string): boolean =>
  (evidence.scriptShares[script] ?? 0) >= SCRIPT_LISTING_MIN_SHARE;

const allowedBy =
  (declared: ReadonlySet<string>) =>
  (tag: AppStoreLocalization): boolean =>
    declared.size === 0 || declared.has(languageOf(tag));

const listingLanguage = (
  { home, description }: Pick<HomeListingText, 'home' | 'description'>,
  contenders: Contenders,
): string | null => {
  const rival = primaryLanguage(home);
  if (rival === null) return null;
  const evidence = languageEvidence(description);
  if (evidence.tokens === 0 || !beatsRivalScript(evidence, rival)) return null;
  if (evidence.script !== null) {
    return dominates(evidence, evidence.script) ? evidence.script : null;
  }
  return bestWordLanguage(evidence, rival, contenders);
};

export function suspectedHomeDefault(
  text: HomeListingText,
): AppStoreLocalization | null {
  const declared = new Set(text.declared.map(declaredLanguage));
  const language = listingLanguage(text, contendersOf(text.home, declared));
  if (language === null) return null;
  const winners = homeDefaultCandidates(text.home)
    .filter(allowedBy(declared))
    .filter((tag) => languageOf(tag) === language);
  return winners.length === 1 ? winners[0] : null;
}

const onlyLocalizationOf = (language: string): AppStoreLocalization | null => {
  const tags = APP_STORE_LOCALIZATION_IDS.filter(
    (tag) => languageOf(tag) === language,
  );
  return tags.length === 1 ? tags[0] : null;
};

const declaresOnly = (
  declared: readonly string[],
  language: string,
): boolean => {
  const languages = new Set(declared.map(declaredLanguage));
  return (
    languages.has(language) &&
    [...languages].every((code) => code === language || code === ENGLISH)
  );
};

export function unreadHomeDefault(
  text: HomeListingText,
): AppStoreLocalization | null {
  const language = listingLanguage(text, null);
  if (language === null || SHARED_SCRIPT_LANGUAGES.has(language)) return null;
  if (readLocalizations(text.home).some((tag) => languageOf(tag) === language))
    return null;
  if (!declaresOnly(text.declared, language)) return null;
  return onlyLocalizationOf(language);
}

export function consoleHomeDefault(
  home: string,
  description: string,
  listing: ConsoleListing | null,
): AppStoreLocalization | null {
  if (listing === null) return null;
  const print = descriptionFingerprint(description);
  const matches = [...listing.fingerprints]
    .filter(([, fingerprint]) => fingerprint === print)
    .map(([localization]) => localization);
  if (matches.length < 2) return matches[0] ?? null;
  const read = readLocalizations(home).find((tag) => matches.includes(tag));
  if (read !== undefined) return read;
  return listing.primary !== null && matches.includes(listing.primary)
    ? listing.primary
    : null;
}

function unlistedNative(
  natives: readonly AppStoreLocalization[],
  candidates: readonly AppStoreLocalization[],
  declared: ReadonlySet<string>,
  evidence: LanguageEvidence,
): AppStoreLocalization | null {
  if (natives.length !== 1 || candidates.length !== 1) return null;
  if (evidence.script !== null) return null;
  const [native] = candidates;
  const language = languageOf(native);
  if (knowsLanguage(language)) return null;
  if (declared.size !== 1 || !declared.has(language)) return null;
  if (evidence.words < UNLISTED_MIN_TOKENS) return null;
  return evidence.englishOnly / evidence.words < UNLISTED_MAX_ENGLISH_SHARE
    ? native
    : null;
}

export function provenHomeDefault(
  proof: HomeDefaultProof,
): AppStoreLocalization | null {
  const named = consoleHomeDefault(
    proof.home,
    proof.description,
    proof.consoleListing,
  );
  if (named !== null) {
    return named === keywordFieldLocalizations(proof.home)[0] ? null : named;
  }
  const echoed = (tag: AppStoreLocalization): boolean =>
    proof.probes.some((probe) => probe.localization === tag && probe.echoed);
  const suspect = suspectedHomeDefault(proof);
  if (suspect !== null) return echoed(suspect) ? suspect : null;
  const unread = unreadHomeDefault(proof);
  if (unread !== null) return unread;
  const natives = nativeLocalizations(proof.home);
  const declared = new Set(proof.declared.map(declaredLanguage));
  const candidates = natives.filter(echoed).filter(allowedBy(declared));
  if (candidates.length === 0) return null;
  const evidence = languageEvidence(proof.description);
  if (evidence.tokens === 0) return null;
  return unlistedNative(natives, candidates, declared, evidence);
}
