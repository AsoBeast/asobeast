import { Store } from '../index';
import { isStopword, normalizeText, tokenize } from '../text';
import { withPlainCommas } from './keyword-field';
import { countChars, KEYWORD_MIN_CHARS } from './limits';
import { readsAsEnglish } from './english-text';
import { GENERIC_WORDS } from './free-words';
import { functionWordTest } from './function-words';
import { isUnsegmented } from '../text-scripts';
import { canBePlural } from './plurals';
import { PLAY_POLICY_TERMS, policyClaims, PolicyField } from './policy-claims';
import { titleNameOf } from './title-name';

export { PLAY_POLICY_TERMS };

export type LintSeverity = 'error' | 'warn' | 'info';

export interface LintIssue {
  rule: string;
  severity: LintSeverity;
  message: string;
  offendingText?: string;
}

export interface LintContext {
  titleWords?: string[];
  subtitleWords?: string[];
  brandTokens?: string[];
  competitorNames?: string[];
  trackedKeywords?: string[];
  ownNames?: string[];
  languages?: string[];
}

const UNDER_UTILIZED_RATIO = 0.7;
const CATEGORY_WORD_TITLES = 2;
const SPECIAL_CHARS = /[™®]/;
const WEAK_HOOK = /^\s*welcome to\b/i;
const CTA_PATTERN =
  /\b(download|try|get started|sign up|start now|start today|start free|join|subscribe|install|upgrade|get the app)\b/i;
const SOCIAL_PROOF_PATTERN =
  /(\b(millions?|billions?|users|downloads|award(?:s|ed)?|editors['’]? choice|apps? of the (?:day|week|month|year)|featured|rated|press|trusted|loved by|reviews?)\b|#1|number one|\d[\d,.]*\+|\bwinners? of\b[^.!?\n]{0,60}\b(?:(?:several|multiple|many|\d+) prizes|best (?:of|app|game)|apple|google play|webby|bafta)\b|\bwinners? \(?20\d\d\b|\b(?:webby|bafta) winners?\b)/i;
const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;

const contentTokens = (text: string): string[] =>
  tokenize(text).filter((token) => !isStopword(token));

const LONE_CASED_LETTER = /^\p{Ll}\p{M}*$/u;

const comparedTokens = (
  text: string,
  languages: readonly string[] = [],
): string[] => {
  const isFunctionWord = functionWordTest(languages);
  return contentTokens(text).filter(
    (token) => !LONE_CASED_LETTER.test(token) && !isFunctionWord(token),
  );
};

const toSet = (words: readonly string[] | undefined): ReadonlySet<string> =>
  new Set((words ?? []).flatMap((word) => tokenize(word)));

const titlesPerWord = (titles: readonly string[]): Map<string, number> => {
  const counts = new Map<string, number>();
  for (const title of titles) {
    for (const word of new Set(contentTokens(title))) {
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return counts;
};

const competitorNameWords = (title: string): string[] => {
  const { text, standsAlone } = titleNameOf(title);
  return standsAlone ? contentTokens(text) : [];
};

const competitorBrands = (
  fieldWords: ReadonlySet<string>,
  context: LintContext,
): ReadonlySet<string> => {
  const ownWords = new Set([
    ...toSet(context.titleWords),
    ...toSet(context.subtitleWords),
    ...toSet(context.trackedKeywords),
    ...GENERIC_WORDS,
  ]);
  const titles = context.competitorNames ?? [];
  const counts = titlesPerWord(titles);
  const isDistinctive = (word: string): boolean =>
    !ownWords.has(word) && (counts.get(word) ?? 0) < CATEGORY_WORD_TITLES;
  return new Set(
    titles
      .map(competitorNameWords)
      .filter((name) =>
        name.every((word) => fieldWords.has(word) && isDistinctive(word)),
      )
      .flat(),
  );
};

const overLimit = (text: string, limit: number): LintIssue[] => {
  const chars = countChars(text);
  if (chars <= limit) {
    return [];
  }
  return [
    {
      rule: 'over-limit',
      severity: 'error',
      message: `Exceeds the ${limit} character limit (${chars}).`,
    },
  ];
};

const underUtilized = (text: string, limit: number): LintIssue[] => {
  const chars = countChars(text.trim());
  if (chars === 0 || chars >= limit * UNDER_UTILIZED_RATIO) {
    return [];
  }
  return [
    {
      rule: 'under-utilized',
      severity: 'warn',
      message: `Only ${chars} of ${limit} characters used.`,
    },
  ];
};

const HAS_DIGIT = /\p{N}/u;

const isShortKeyword = (part: string): boolean =>
  part.length > 0 &&
  countChars(part) < KEYWORD_MIN_CHARS &&
  !isUnsegmented(part) &&
  !HAS_DIGIT.test(part);

const shortKeywords = (field: string): LintIssue[] =>
  field
    .split(',')
    .map((part) => part.trim())
    .filter(isShortKeyword)
    .map((part) => ({
      rule: 'short-keyword',
      severity: 'warn' as const,
      message: `"${part}" is shorter than ${KEYWORD_MIN_CHARS} characters; App Store Connect may ignore it.`,
      offendingText: part,
    }));

const policyTerms = (
  text: string,
  field: PolicyField,
  ownNames: readonly string[] = [],
): LintIssue[] =>
  policyClaims(text, field, ownNames).map(({ term, claim }) => ({
    rule: 'policy-term',
    severity: claim ? 'error' : 'warn',
    message: claim
      ? `Google Play does not allow "${term}" here.`
      : `"${term}" may read as a claim on Google Play; keep it out of a sentence that sells.`,
    offendingText: term,
  }));

const emoji = (text: string): LintIssue[] => {
  const found = EMOJI.exec(text);
  return found
    ? [
        {
          rule: 'emoji',
          severity: 'error',
          message: 'Google Play does not allow emoji in the title.',
          offendingText: found[0],
        },
      ]
    : [];
};

const keywordStuffing = (
  text: string,
  languages?: readonly string[],
): LintIssue[] => {
  const counts = new Map<string, number>();
  for (const token of comparedTokens(text, languages)) {
    counts.set(token, (counts.get(token) ?? 0) + 1);
  }
  const issues: LintIssue[] = [];
  for (const [token, count] of counts) {
    if (count > 1) {
      issues.push({
        rule: 'keyword-stuffing',
        severity: 'warn',
        message: `"${token}" is repeated ${count} times.`,
        offendingText: token,
      });
    }
  }
  return issues;
};

interface RepeatCheck {
  against: ReadonlySet<string>;
  rule: string;
  label: string;
  severity?: LintSeverity;
}

const repeats = (
  text: string,
  { against, rule, label, severity = 'error' }: RepeatCheck,
  languages?: readonly string[],
): LintIssue[] => {
  const seen = new Set<string>();
  const issues: LintIssue[] = [];
  for (const token of comparedTokens(text, languages)) {
    if (against.has(token) && !seen.has(token)) {
      seen.add(token);
      issues.push({
        rule,
        severity,
        message: `"${token}" already appears in the ${label}.`,
        offendingText: token,
      });
    }
  }
  return issues;
};

const titleRepeats = ({ titleWords }: LintContext): RepeatCheck => ({
  against: toSet(titleWords),
  rule: 'repeats-title-word',
  label: 'title',
});

const coveredPhraseIndices = (
  textTokens: readonly string[],
  tracked: readonly string[],
): ReadonlySet<number> => {
  const covered = new Set<number>();
  for (const keyword of tracked) {
    const kwTokens = tokenize(keyword);
    if (kwTokens.length < 2 || kwTokens.length > textTokens.length) {
      continue;
    }
    for (let i = 0; i <= textTokens.length - kwTokens.length; i++) {
      if (kwTokens.every((token, offset) => textTokens[i + offset] === token)) {
        for (let offset = 0; offset < kwTokens.length; offset++) {
          covered.add(i + offset);
        }
      }
    }
  }
  return covered;
};

export function lintTitle(
  title: string,
  limit = 30,
  store: Store = 'APP_STORE',
  context: LintContext = {},
): LintIssue[] {
  const issues: LintIssue[] = [
    ...overLimit(title, limit),
    ...underUtilized(title, limit),
    ...keywordStuffing(title, context.languages),
    ...(store === 'GOOGLE_PLAY'
      ? [...policyTerms(title, 'title', context.ownNames), ...emoji(title)]
      : []),
  ];
  const special = title.match(SPECIAL_CHARS);
  if (special) {
    issues.push({
      rule: 'special-characters',
      severity: 'warn',
      message: 'Special characters (™, ®) waste indexed characters.',
      offendingText: special[0],
    });
  }
  return issues;
}

export function lintSubtitle(
  subtitle: string,
  context: LintContext = {},
  limit = 30,
): LintIssue[] {
  return [
    ...overLimit(subtitle, limit),
    ...underUtilized(subtitle, limit),
    ...repeats(subtitle, titleRepeats(context), context.languages),
    ...keywordStuffing(subtitle, context.languages),
  ];
}

export function lintShortDescription(
  text: string,
  context: LintContext = {},
  limit = 80,
): LintIssue[] {
  const tracked = context.trackedKeywords ?? [];
  const textTokens = tokenize(text);
  const coveredIndices = coveredPhraseIndices(textTokens, tracked);
  const uncoveredText = textTokens
    .filter((_, index) => !coveredIndices.has(index))
    .join(' ');

  const issues: LintIssue[] = [
    ...overLimit(text, limit),
    ...underUtilized(text, limit),
    ...repeats(
      uncoveredText,
      { ...titleRepeats(context), severity: 'warn' },
      context.languages,
    ),
    ...keywordStuffing(text, context.languages),
    ...policyTerms(text, 'shortDescription'),
  ];

  if (text.trim().length > 0 && tracked.length > 0) {
    const haystack = ` ${normalizeText(text)} `;
    const covers = tracked.some((keyword) => {
      const normalized = normalizeText(keyword);
      return normalized.length > 0 && haystack.includes(` ${normalized} `);
    });
    if (!covers) {
      issues.push({
        rule: 'no-tracked-keyword',
        severity: 'warn',
        message: 'No tracked keyword appears in the short description.',
      });
    }
  }

  return issues;
}

const pluralForms = (
  tokens: readonly string[],
  stems: ReadonlySet<string>,
): LintIssue[] => {
  const issues: LintIssue[] = [];
  const pluralSeen = new Set<string>();
  for (const token of tokens) {
    if (token.endsWith('s') && canBePlural(token)) {
      const stem = token.slice(0, -1);
      if (stems.has(stem) && !pluralSeen.has(token)) {
        pluralSeen.add(token);
        issues.push({
          rule: 'plural-form',
          severity: 'warn',
          message: `Apple indexes both forms; "${token}" duplicates "${stem}".`,
          offendingText: token,
        });
      }
    }
  }
  return issues;
};

export function lintKeywordField(
  text: string,
  context: LintContext = {},
  limit = 100,
): LintIssue[] {
  const field = withPlainCommas(text);
  const issues: LintIssue[] = [
    ...overLimit(field, limit),
    ...underUtilized(field, limit),
    ...shortKeywords(field),
    ...repeats(field, titleRepeats(context), context.languages),
    ...repeats(
      field,
      {
        against: toSet(context.subtitleWords),
        rule: 'repeats-subtitle-word',
        label: 'subtitle',
      },
      context.languages,
    ),
  ];

  const spaceMatch = field.match(/,\s+\S/);
  if (spaceMatch) {
    issues.push({
      rule: 'space-after-comma',
      severity: 'error',
      message: 'Remove spaces after commas to save characters.',
      offendingText: spaceMatch[0],
    });
  }

  const tokens = tokenize(field);
  const stems = new Set([
    ...tokens,
    ...toSet(context.titleWords),
    ...toSet(context.subtitleWords),
  ]);
  issues.push(...pluralForms(tokens, stems));

  const genericSeen = new Set<string>();
  for (const token of tokens) {
    if (GENERIC_WORDS.has(token) && !genericSeen.has(token)) {
      genericSeen.add(token);
      issues.push({
        rule: 'contains-generic-word',
        severity: 'error',
        message: `Generic word "${token}" wastes characters.`,
        offendingText: token,
      });
    }
  }

  issues.push(
    ...repeats(
      field,
      {
        against: toSet(context.brandTokens),
        rule: 'contains-own-brand',
        label: 'app brand name',
      },
      context.languages,
    ),
  );

  const competitors = competitorBrands(new Set(tokens), context);
  const competitorSeen = new Set<string>();
  for (const token of tokens) {
    if (competitors.has(token) && !competitorSeen.has(token)) {
      competitorSeen.add(token);
      issues.push({
        rule: 'contains-competitor-brand',
        severity: 'warn',
        message: `"${token}" is in the name of a competitor app. Apple does not allow other apps' names, so keep it only as an ordinary word.`,
        offendingText: token,
      });
    }
  }

  return issues;
}

export function lintDescription(
  description: string,
  limit = 4000,
  languages: readonly string[] = [],
): LintIssue[] {
  const issues: LintIssue[] = [...overLimit(description, limit)];
  const trimmed = description.trim();
  if (trimmed.length === 0) {
    return issues;
  }

  if (WEAK_HOOK.test(description)) {
    issues.push({
      rule: 'weak-hook',
      severity: 'warn',
      message: 'Opening with "welcome to" wastes the above-the-fold hook.',
    });
  }
  const english = readsAsEnglish(description, languages);
  if (english && !CTA_PATTERN.test(description)) {
    issues.push({
      rule: 'no-cta',
      severity: 'info',
      message: 'No clear call to action detected.',
    });
  }
  if (english && !SOCIAL_PROOF_PATTERN.test(description)) {
    issues.push({
      rule: 'no-social-proof',
      severity: 'info',
      message: 'No social proof (awards, press, user counts) detected.',
    });
  }
  if (!/[\n•‣▪·]/.test(description)) {
    issues.push({
      rule: 'no-formatting',
      severity: 'info',
      message: 'No line breaks or bullets; add formatting for readability.',
    });
  }
  return issues;
}
