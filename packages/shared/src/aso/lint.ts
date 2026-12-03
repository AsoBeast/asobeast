import { Store } from '../index';
import { isStopword, normalizeText, tokenize } from '../text';
import { countChars, KEYWORD_MIN_CHARS } from './limits';
import { canBePlural } from './plurals';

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
}

const UNDER_UTILIZED_RATIO = 0.7;
const GENERIC_WORDS: ReadonlySet<string> = new Set(['app', 'apps', 'free']);
const CATEGORY_WORD_TITLES = 2;
const SPECIAL_CHARS = /[™®]/;
const WEAK_HOOK = /^\s*welcome to\b/i;
const CTA_PATTERN =
  /\b(download|try|get started|sign up|start now|start today|start free|join|subscribe|install|upgrade|get the app)\b/i;
const SOCIAL_PROOF_PATTERN =
  /(\b(million|users|downloads|awarded?|featured|rated|press|trusted|loved by|reviews?)\b|#1|number one|\d[\d,.]*\+)/i;
const PLAY_CLAIM_TERMS = [
  'best',
  'top',
  'free',
  'new',
  'discount',
  'sale',
  'number one',
] as const;
const PLAY_CALL_TO_ACTION_TERMS = [
  'download now',
  'install now',
  'play now',
  'update now',
  'get it now',
] as const;
const PLAY_POLICY_TERMS = [
  ...PLAY_CLAIM_TERMS,
  ...PLAY_CALL_TO_ACTION_TERMS,
] as const;
const RANK_CLAIM = /#\s?1(?!\d)/;
const EMOJI = /(?![©®™])\p{Extended_Pictographic}/u;

const contentTokens = (text: string): string[] =>
  tokenize(text).filter((token) => !isStopword(token));

const toSet = (words: readonly string[] | undefined): ReadonlySet<string> =>
  new Set((words ?? []).flatMap((word) => tokenize(word)));

const competitorBrands = (context: LintContext): ReadonlySet<string> => {
  const ownWords = new Set([
    ...toSet(context.titleWords),
    ...toSet(context.subtitleWords),
    ...toSet(context.trackedKeywords),
    ...GENERIC_WORDS,
  ]);
  const titles = new Map<string, number>();
  for (const name of context.competitorNames ?? []) {
    for (const token of new Set(contentTokens(name))) {
      titles.set(token, (titles.get(token) ?? 0) + 1);
    }
  }
  return new Set(
    [...titles]
      .filter(
        ([token, count]) =>
          count < CATEGORY_WORD_TITLES && !ownWords.has(token),
      )
      .map(([token]) => token),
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

const shortKeywords = (field: string): LintIssue[] =>
  field
    .split(',')
    .map((part) => part.trim())
    .filter((part) => part.length > 0 && countChars(part) < KEYWORD_MIN_CHARS)
    .map((part) => ({
      rule: 'short-keyword',
      severity: 'warn' as const,
      message: `"${part}" is shorter than ${KEYWORD_MIN_CHARS} characters; App Store Connect ignores it.`,
      offendingText: part,
    }));

const containsTerm = (text: string, term: string): boolean =>
  ` ${normalizeText(text)} `.includes(` ${term} `);

const policyTerms = (
  text: string,
  terms: readonly string[] = PLAY_POLICY_TERMS,
): LintIssue[] => {
  const found = terms.filter((term) => containsTerm(text, term));
  const rank = RANK_CLAIM.exec(text);
  return [...found, ...(rank ? [rank[0]] : [])].map((term) => ({
    rule: 'policy-term',
    severity: 'error' as const,
    message: `Google Play does not allow "${term}" here.`,
    offendingText: term,
  }));
};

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

const keywordStuffing = (text: string): LintIssue[] => {
  const counts = new Map<string, number>();
  for (const token of contentTokens(text)) {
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

const repeatsTokens = (
  tokens: readonly string[],
  against: ReadonlySet<string>,
  rule: string,
  label: string,
  severity: LintSeverity = 'error',
): LintIssue[] => {
  const seen = new Set<string>();
  const issues: LintIssue[] = [];
  for (const token of tokens) {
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

const repeats = (
  text: string,
  against: ReadonlySet<string>,
  rule: string,
  label: string,
  severity: LintSeverity = 'error',
): LintIssue[] =>
  repeatsTokens(contentTokens(text), against, rule, label, severity);

const coveredTokenIndices = (
  textTokens: readonly string[],
  tracked: readonly string[],
): ReadonlySet<number> => {
  const covered = new Set<number>();
  for (const keyword of tracked) {
    const kwTokens = tokenize(keyword);
    if (kwTokens.length === 0 || kwTokens.length > textTokens.length) {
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
): LintIssue[] {
  const issues: LintIssue[] = [
    ...overLimit(title, limit),
    ...underUtilized(title, limit),
    ...keywordStuffing(title),
    ...(store === 'GOOGLE_PLAY'
      ? [...policyTerms(title), ...emoji(title)]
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
    ...repeats(
      subtitle,
      toSet(context.titleWords),
      'repeats-title-word',
      'title',
    ),
    ...keywordStuffing(subtitle),
  ];
}

export function lintShortDescription(
  text: string,
  context: LintContext = {},
  limit = 80,
): LintIssue[] {
  const tracked = context.trackedKeywords ?? [];
  const textTokens = tokenize(text);
  const coveredIndices = coveredTokenIndices(textTokens, tracked);
  const uncoveredContentTokens = textTokens.filter(
    (token, index) => !coveredIndices.has(index) && !isStopword(token),
  );

  const issues: LintIssue[] = [
    ...overLimit(text, limit),
    ...underUtilized(text, limit),
    ...repeatsTokens(
      uncoveredContentTokens,
      toSet(context.titleWords),
      'repeats-title-word',
      'title',
      'warn',
    ),
    ...keywordStuffing(text),
    ...policyTerms(text),
  ];

  if (
    text.trim().length > 0 &&
    tracked.length > 0 &&
    coveredIndices.size === 0
  ) {
    issues.push({
      rule: 'no-tracked-keyword',
      severity: 'warn',
      message: 'No tracked keyword appears in the short description.',
    });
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
  field: string,
  context: LintContext = {},
  limit = 100,
): LintIssue[] {
  const issues: LintIssue[] = [
    ...overLimit(field, limit),
    ...underUtilized(field, limit),
    ...shortKeywords(field),
    ...repeats(field, toSet(context.titleWords), 'repeats-title-word', 'title'),
    ...repeats(
      field,
      toSet(context.subtitleWords),
      'repeats-subtitle-word',
      'subtitle',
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
      toSet(context.brandTokens),
      'contains-own-brand',
      'app brand name',
    ),
  );

  const competitors = competitorBrands(context);
  const competitorSeen = new Set<string>();
  for (const token of tokens) {
    if (competitors.has(token) && !competitorSeen.has(token)) {
      competitorSeen.add(token);
      issues.push({
        rule: 'contains-competitor-brand',
        severity: 'error',
        message: `"${token}" is a competitor brand name (policy violation).`,
        offendingText: token,
      });
    }
  }

  return issues;
}

export function lintDescription(
  description: string,
  limit = 4000,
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
  if (!CTA_PATTERN.test(description)) {
    issues.push({
      rule: 'no-cta',
      severity: 'info',
      message: 'No clear call to action detected.',
    });
  }
  if (!SOCIAL_PROOF_PATTERN.test(description)) {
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
