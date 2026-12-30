import { KeywordSource, Store } from '@prisma/client';
import {
  countChars,
  KEYWORD_FIELD_CHAR_LIMIT,
  LintIssue,
  LintSeverity,
  MetadataField,
  isUnsegmented,
  tokenize,
  lintDescription,
  lintKeywordField,
  lintShortDescription,
  lintSubtitle,
  lintTitle,
  claimsInTitle,
  cutClaims,
  readApart,
  titleNameOf,
  readsAsEnglish,
  STORE_FIELD_LIMITS,
} from '@asobeast/shared';
import { round1 } from '../audit-engine';
import { counted } from '../audit-format';
import {
  AuditContext,
  AuditKeyword,
  brandTier,
  bucketTexts,
  charUsageScore,
  check,
  COMPETITORS_UNLOCK,
  competitorTitles,
  countPhrase,
  coversPhrase,
  KEYWORD_FIELD_UNLOCK,
  KEYWORDS_UNLOCK,
  lintContext,
  lintScore,
  listingTargets,
  priorityKeywords,
  quoteList,
  RubricCheck,
  safeTargets,
  TITLE_FULL_CHARS,
  TITLE_PARTIAL_CHARS,
  uniquenessScore,
} from '../audit-scoring';
import { backsKeyword } from '../../metadata/claim-blocks';
import type { KeywordPlacement } from '../../metadata/keyword-placements';
import {
  bestTitleMatch,
  titleKeywordAdvice,
  titleKeywordDetail,
} from './title-keyword-match';

export const SHORT_DESCRIPTION_LIMIT =
  STORE_FIELD_LIMITS.GOOGLE_PLAY.shortDescription!.limit;
export const SHORT_DESCRIPTION_FULL_CHARS = 77;
export const SHORT_DESCRIPTION_PARTIAL_CHARS = 60;
export const COVERAGE_SAMPLE = 5;

const POLICY_RULES = ['policy-term', 'emoji'];

const coverageScore = (covered: number): number => {
  if (covered >= 2) return 10;
  return covered === 1 ? 6 : 0;
};

export const TITLE_LIMIT = STORE_FIELD_LIMITS.APP_STORE.title!.limit;
export const SUBTITLE_LIMIT = STORE_FIELD_LIMITS.APP_STORE.subtitle!.limit;
export const KEYWORD_FIELD_FULL_CHARS = 90;
export const LOW_RELEVANCE = 40;

export const BRAND_TITLE_SCORE: Readonly<Record<string, number>> =
  Object.freeze({ dominant: 8, established: 4, challenger: 0 });

const SEVERITY_RANK: Record<LintSeverity, number> = {
  error: 0,
  warn: 1,
  info: 2,
};

const LENGTH_RULES = ['over-limit', 'under-utilized'];

const policyIssues = (issues: LintIssue[]): LintIssue[] =>
  issues
    .filter((issue) => !LENGTH_RULES.includes(issue.rule))
    .sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity]);

const repeatDetail = (count: number): string =>
  count === 1
    ? '1 word repeats the title.'
    : `${count} words repeat the title.`;

const foundDetail = (count: number, issue: string): string =>
  `${counted(count, issue)} found.`;

const TITLE_POLICY_FIXES: Readonly<Record<string, string>> = Object.freeze({
  'policy-term':
    'Google Play does not allow performance or price claims such as \u201cbest\u201d, \u201c#1\u201d, \u201ctop\u201d or \u201cfree\u201d in titles.',
  emoji: 'Google Play does not allow emoji in the title.',
  'special-characters':
    'Symbols such as \u2122 and \u00ae spend characters Apple indexes.',
  'keyword-stuffing':
    'Repeating a word adds nothing to search and reads as stuffing.',
});

const KEYWORD_FIELD_FIXES: Readonly<Record<string, string>> = Object.freeze({
  'repeats-title-word': 'It is already indexed from your title.',
  'repeats-subtitle-word': 'It is already indexed from your subtitle.',
  'plural-form': 'Apple matches singular and plural, so the stem is enough.',
  'contains-generic-word':
    'Words like \u201capp\u201d and \u201cfree\u201d waste characters.',
  'contains-own-brand': 'Your app and company name are already searchable.',
  'short-keyword': 'Apple may ignore keywords of two characters or fewer.',
  'space-after-comma':
    'Spaces after commas spend characters Apple does not index.',
});

const writableTargets = (context: AuditContext): AuditKeyword[] =>
  listingTargets(context).filter(
    ({ text }) => !claimsInTitle(text, context.ownNames),
  );

interface CarriedTarget extends AuditKeyword {
  sources: AuditKeyword[];
}

type CarryingField = 'title' | 'subtitle';

const carriedText = (
  context: AuditContext,
  field: CarryingField,
  keyword: string,
): string => {
  const { title, subtitle, ownNames, languages } = context;
  const names = [...ownNames, titleNameOf(title).text];
  const cut = cutClaims(keyword, names, languages);
  const plain = cutClaims(keyword, ownNames, languages);
  const heldIn = (words: string, texts: string[]) =>
    texts.find(
      (text) =>
        text !== '' && backsKeyword(context, text) && coversPhrase(words, text),
    );
  const held =
    heldIn(title, [keyword, cut.text, plain.text]) ??
    (field === 'subtitle'
      ? heldIn(subtitle ?? '', [cut.text, plain.text, keyword])
      : undefined);
  if (held !== undefined) return held;
  return cut.readsAlone && !claimsInTitle(cut.text, ownNames) ? cut.text : '';
};

const carriedTargets = (
  context: AuditContext,
  field: CarryingField,
): CarriedTarget[] => {
  const carried = new Map<string, CarriedTarget>();
  for (const keyword of safeTargets(context)) {
    const text = carriedText(context, field, keyword.text);
    if (text === '' || !backsKeyword(context, text)) continue;
    const target = carried.get(text) ?? { ...keyword, text, sources: [] };
    target.sources.push(keyword);
    carried.set(text, target);
  }
  return [...carried.values()];
};

const candidateKeyword = (
  context: AuditContext,
  unused: number,
): AuditKeyword | null =>
  writableTargets(context).find(
    (keyword) => keyword.uncovered && countChars(keyword.text) + 1 <= unused,
  ) ?? null;

const lengthAdvice = (
  context: AuditContext,
  field: 'title' | 'subtitle',
  chars: number,
  limit: number,
) => {
  const unused = limit - chars;
  const candidate = candidateKeyword(context, unused);
  return {
    title: `Use the ${unused} unused ${field} characters`,
    fix: candidate
      ? `Add \u201c${candidate.text}\u201d (${countChars(candidate.text)} characters), your best uncovered keyword that still fits.`
      : `${field === 'title' ? 'Titles' : 'Subtitles'} under ${TITLE_FULL_CHARS} characters leave indexed space unused.`,
  };
};

const JUDGED_BY_USE: ReadonlySet<string> = new Set([
  'policy-term',
  'contains-competitor-brand',
]);

const policyAdvice = (
  issues: LintIssue[],
  field: string,
  fixes: Readonly<Record<string, string>>,
) => {
  const first = issues[0];
  if (!first) {
    return null;
  }
  const term = first.offendingText ?? first.rule;
  const ownerDecides =
    JUDGED_BY_USE.has(first.rule) && first.severity !== 'error';
  const title =
    first.rule === 'keyword-stuffing'
      ? `Say \u201c${term}\u201d once in your ${field}`
      : ownerDecides
        ? `Check \u201c${term}\u201d in your ${field}`
        : `Remove \u201c${term}\u201d from your ${field}`;
  return {
    title,
    fix: ownerDecides ? first.message : (fixes[first.rule] ?? first.message),
  };
};

export const titleChecks = (context: AuditContext): RubricCheck[] => {
  const primary = carriedTargets(context, 'title').filter(
    (keyword) => keyword.bucket === 'primary',
  );
  const tracksPrimary = bucketTexts(context.keywords, 'primary').length > 0;
  const match = bestTitleMatch(context.title, primary);
  const tier = brandTier(context.ratingCount);
  const chars = countChars(context.title);
  const titleLint = policyIssues(
    lintTitle(context.title, TITLE_LIMIT, context.store, {
      ownNames: context.ownNames,
      languages: [...context.languages],
    }),
  );
  const titles = competitorTitles(context);
  const overlap = mostSimilarTitle(context.title, titles);

  return [
    check({
      id: 'title-keyword',
      label: 'Primary keyword in title',
      source: 'keywords',
      weight: 3,
      score:
        primary.length === 0
          ? null
          : match.score === 0
            ? BRAND_TITLE_SCORE[tier]
            : match.score,
      detail: titleKeywordDetail(match, primary, tracksPrimary),
      unlock: tracksPrimary ? null : KEYWORDS_UNLOCK,
      advice: titleKeywordAdvice(match, primary[0] ?? null, TITLE_LIMIT),
    }),
    check({
      id: 'title-length',
      label: 'Character usage',
      source: 'store',
      weight: 2,
      score: charUsageScore(chars, TITLE_FULL_CHARS, TITLE_PARTIAL_CHARS),
      detail: `${chars} of ${TITLE_LIMIT} characters used.`,
      advice: lengthAdvice(context, 'title', chars, TITLE_LIMIT),
    }),
    check({
      id: 'title-policy',
      label: 'Store policy and formatting',
      source: 'store',
      weight: 2,
      heuristic: true,
      score: lintScore(titleLint),
      detail:
        titleLint.length === 0
          ? 'No policy or formatting issues found.'
          : foundDetail(titleLint.length, 'policy or formatting issue'),
      advice: policyAdvice(titleLint, 'title', TITLE_POLICY_FIXES),
    }),
    check({
      id: 'title-uniqueness',
      label: 'Distinct from competitors',
      source: 'competitors',
      weight: 1,
      score:
        titles.length === 0 ? null : uniquenessScore(context.title, titles),
      detail:
        overlap === null
          ? 'No competitor titles to compare against.'
          : `${overlap.percent}% of your title's words also appear in \u201c${overlap.title}\u201d.`,
      unlock: COMPETITORS_UNLOCK,
      advice: overlap
        ? {
            title: `Set your title apart from \u201c${overlap.title}\u201d`,
            fix: `${overlap.percent}% of your title's words also appear in \u201c${overlap.title}\u201d. Lead with what only you offer.`,
          }
        : null,
    }),
  ];
};

const cleanPlacementIn =
  (context: AuditContext, field: MetadataField) =>
  (keyword: AuditKeyword): KeywordPlacement[] => {
    const placement = context.placements
      .get(keyword.id)
      ?.find((candidate) => candidate.field === field);
    return placement && placement.room && placement.blockedBy.length === 0
      ? [placement]
      : [];
  };

interface AdviceTarget extends KeywordPlacement {
  keyword: string;
}

const adviceTarget = (
  context: AuditContext,
  field: MetadataField,
  missing: readonly AuditKeyword[],
): AdviceTarget | null =>
  missing.flatMap((keyword) =>
    cleanPlacementIn(
      context,
      field,
    )(keyword).map((placement) => ({
      ...placement,
      keyword: keyword.text,
    })),
  )[0] ?? null;

const quotedWords = (words: readonly string[]): string => {
  const quoted = words.map((word) => `\u201c${word}\u201d`);
  return quoted.length < 2
    ? quoted.join('')
    : `${quoted.slice(0, -1).join(', ')} and ${quoted.at(-1)}`;
};

const isApart = ({ keyword, words }: AdviceTarget): boolean =>
  readApart(keyword, words.split(' '));

const wordsToWrite = (target: AdviceTarget): string =>
  isApart(target)
    ? quotedWords(target.words.split(' '))
    : `\u201c${target.words}\u201d`;

const removalSentence = (placement: KeywordPlacement): string =>
  placement.removes
    ? ` Take ${quotedWords(placement.removes.words.split(','))} out of your keyword field so it does not repeat the subtitle.`
    : '';

export const SUBTITLE_COVERAGE_SAMPLE = 5;

const unreadSubtitleCheck = (): RubricCheck =>
  check({
    id: 'subtitle-read',
    label: 'Subtitle',
    source: 'store',
    weight: 1,
    score: null,
    detail:
      'The subtitle could not be read from the App Store, so it is not scored. The next refresh tries again.',
  });

const nothingToLookFor = (
  tracked: AuditKeyword[],
  carried: CarriedTarget[],
): string =>
  carried.flatMap(({ sources }) => sources).length < tracked.length
    ? 'None of your priority keywords outside the title can be judged in the subtitle.'
    : 'No priority keywords outside the title to look for.';

export const subtitleChecks = (context: AuditContext): RubricCheck[] => {
  if (context.subtitleUnread) return [unreadSubtitleCheck()];
  const subtitle = context.subtitle ?? '';
  const empty = subtitle.trim().length === 0;
  const chars = countChars(subtitle);
  const tracked = priorityKeywords(context.keywords);
  const carried = carriedTargets(context, 'subtitle');
  const outsideTitle = carried
    .filter((keyword) => !coversPhrase(context.title, keyword.text))
    .slice(0, SUBTITLE_COVERAGE_SAMPLE);
  const covered = outsideTitle.filter((keyword) =>
    coversPhrase(subtitle, keyword.text),
  );
  const missing = outsideTitle.filter(
    (keyword) => !coversPhrase(subtitle, keyword.text),
  );
  const target = adviceTarget(
    context,
    'subtitle',
    missing.flatMap(({ sources }) => sources),
  );
  const repetition = lintSubtitle(subtitle, lintContext(context)).filter(
    (issue) => issue.rule === 'repeats-title-word',
  );

  const checks: RubricCheck[] = [
    check({
      id: 'subtitle-keyword',
      label: 'Priority keywords present',
      source: 'keywords',
      weight: 3,
      score:
        outsideTitle.length === 0
          ? null
          : empty
            ? 0
            : coverageScore(covered.length),
      detail:
        outsideTitle.length === 0
          ? nothingToLookFor(tracked, carried)
          : `${covered.length} of ${outsideTitle.length} priority keywords appear in the subtitle.`,
      unlock: tracked.length > 0 ? null : KEYWORDS_UNLOCK,
      advice: target
        ? {
            title: `Add ${wordsToWrite(target)} to your subtitle`,
            fix: `The subtitle is indexed right after the title. It covers ${
              covered.length === 0
                ? 'none'
                : quoteList(covered.map((keyword) => keyword.text))
            } of your priority keywords; add ${wordsToWrite(target)}${isApart(target) ? ' in a phrase that makes sense' : ''}.${removalSentence(target)}`,
          }
        : missing.length > 0
          ? null
          : {
              title: 'Cover more priority keywords in your subtitle',
              fix: 'Only one priority keyword sits outside your title. Score more keywords so the subtitle can carry two.',
            },
    }),
    check({
      id: 'subtitle-length',
      label: 'Character usage',
      source: 'store',
      weight: 2,
      score: empty
        ? 0
        : charUsageScore(chars, TITLE_FULL_CHARS, TITLE_PARTIAL_CHARS),
      detail: `${chars} of ${SUBTITLE_LIMIT} characters used.`,
      advice: empty
        ? {
            title: 'Add a subtitle',
            fix: `The subtitle is the second indexed field on the App Store and it is empty. Pair a benefit with a secondary keyword in up to ${SUBTITLE_LIMIT} characters.`,
          }
        : lengthAdvice(context, 'subtitle', chars, SUBTITLE_LIMIT),
    }),
  ];

  if (empty) {
    return checks;
  }

  const repeated = repetition[0]?.offendingText ?? null;
  return [
    ...checks,
    check({
      id: 'subtitle-no-repetition',
      label: 'No repetition of the title',
      source: 'store',
      weight: 2,
      heuristic: true,
      score: lintScore(repetition),
      detail: repeatDetail(repetition.length),
      advice: repeated
        ? {
            title: `Replace \u201c${repeated}\u201d in your subtitle`,
            fix: `\u201c${repeated}\u201d is already in your title. Apple indexes each word once, so the subtitle should bring new words.`,
          }
        : null,
    }),
  ];
};

export const keywordFieldChecks = (context: AuditContext): RubricCheck[] => {
  const field = context.keywordField;
  if (field === null || field.trim().length === 0) {
    return [
      check({
        id: 'keyword-field-saved',
        label: 'Keyword field',
        source: 'keywords',
        weight: 1,
        score: null,
        detail: 'No keyword field saved.',
        unlock: KEYWORD_FIELD_UNLOCK,
      }),
    ];
  }

  const chars = countChars(field);
  const hygiene = policyIssues(
    lintKeywordField(field, lintContext(context), KEYWORD_FIELD_CHAR_LIMIT),
  );
  const candidates = listingTargets(context).filter(
    (keyword) => keyword.uncovered,
  );
  const rated = context.keywords.filter(
    (keyword) =>
      keyword.source === KeywordSource.KEYWORD_FIELD && keyword.relevance > 0,
  );
  const low = rated.filter((keyword) => keyword.relevance < LOW_RELEVANCE);

  const checks: RubricCheck[] = [
    check({
      id: 'keyword-field-length',
      label: 'Character usage',
      source: 'keywords',
      weight: 2,
      score:
        chars > KEYWORD_FIELD_CHAR_LIMIT
          ? 0
          : chars >= KEYWORD_FIELD_FULL_CHARS
            ? 10
            : round1((chars / KEYWORD_FIELD_FULL_CHARS) * 10),
      detail: `${chars} of ${KEYWORD_FIELD_CHAR_LIMIT} characters used.`,
      advice:
        chars > KEYWORD_FIELD_CHAR_LIMIT
          ? {
              title: `Cut your keyword field to ${KEYWORD_FIELD_CHAR_LIMIT} characters`,
              fix: `It uses ${chars} characters, and App Store Connect refuses more than ${KEYWORD_FIELD_CHAR_LIMIT}.`,
            }
          : {
              title: `Fill the ${KEYWORD_FIELD_CHAR_LIMIT - chars} unused keyword field characters`,
              fix: `Add comma separated terms you track but do not cover yet${
                candidates.length === 0
                  ? ''
                  : `, such as ${quoteList(candidates.map((keyword) => keyword.text))}`
              }.`,
            },
    }),
    check({
      id: 'keyword-field-hygiene',
      label: 'Keyword field hygiene',
      source: 'keywords',
      weight: 3,
      heuristic: true,
      score: lintScore(hygiene),
      detail:
        hygiene.length === 0
          ? 'No wasted or disallowed terms found.'
          : `${hygiene.length} wasted or disallowed terms found.`,
      advice: policyAdvice(hygiene, 'keyword field', KEYWORD_FIELD_FIXES),
    }),
  ];

  if (rated.length === 0) {
    return checks;
  }

  return [
    ...checks,
    check({
      id: 'keyword-field-relevance',
      label: 'Keyword relevance',
      source: 'keywords',
      weight: 1,
      score:
        rated.reduce((sum, keyword) => sum + keyword.relevance, 0) /
        rated.length /
        10,
      detail: `Average relevance of ${rated.length} keyword field entries.`,
      advice: {
        title: 'Swap low relevance keywords out of your field',
        fix:
          low.length === 0
            ? 'Rate your keyword field entries for relevance and replace the weakest ones.'
            : `${quoteList(low.map((keyword) => keyword.text))} score under ${LOW_RELEVANCE} for relevance to your listing.`,
      },
    }),
  ];
};

const mostSimilarTitle = (
  title: string,
  competitors: string[],
): { title: string; percent: number } | null => {
  const mine = new Set(tokenize(title));
  if (competitors.length === 0 || mine.size === 0) {
    return null;
  }
  let best: { title: string; percent: number } | null = null;
  for (const competitor of competitors) {
    const theirs = new Set(tokenize(competitor));
    const shared = [...mine].filter((token) => theirs.has(token)).length;
    const percent = Math.round((shared / mine.size) * 100);
    if (!best || percent > best.percent) {
      best = { title: competitor, percent };
    }
  }
  return best;
};

export const DESCRIPTION_ABOVE_FOLD_CHARS = 167;
export const DESCRIPTION_HOOK_MIN_WORDS = 3;
export const DESCRIPTION_HOOK_QUOTED_CHARS = 60;
export const DESCRIPTION_COVERAGE_SAMPLE = 10;

export const KEYWORD_FREQUENCY_BANDS = [
  { min: 10, score: 3 },
  { min: 7, score: 7 },
  { min: 3, score: 10 },
  { min: 2, score: 7 },
  { min: 1, score: 4 },
] as const;

export const COVERAGE_SHARE_BANDS = [
  { min: 0.8, score: 10 },
  { min: 0.5, score: 7 },
  { min: 0.25, score: 4 },
] as const;

const CONVERSION_CHECKS = [
  {
    id: 'description-cta',
    label: 'Call to action',
    rule: 'no-cta',
    englishOnly: true,
    weight: 1,
    detail: 'Checked for a clear call to action.',
    advice: {
      title: 'End your description with a call to action',
      fix: 'Close with one line telling the reader what to do next.',
    },
  },
  {
    id: 'description-social-proof',
    label: 'Social proof',
    rule: 'no-social-proof',
    englishOnly: true,
    weight: 1,
    detail: 'Checked for awards, press or user counts.',
    advice: {
      title: 'Add social proof to your description',
      fix: 'Mention ratings, downloads, awards or press you can verify.',
    },
  },
  {
    id: 'description-formatting',
    label: 'Readable formatting',
    rule: 'no-formatting',
    englishOnly: false,
    weight: 1,
    detail: 'Checked for line breaks and bullets.',
    advice: {
      title: 'Break your description into short sections',
      fix: 'Use line breaks and bullets; walls of text are skipped.',
    },
  },
] as const;

const firstLine = (description: string): string =>
  description.trim().split('\n')[0]?.trim() ?? '';

const clipped = (text: string, limit: number): string =>
  Array.from(text).slice(0, limit).join('').trim();

const quotedOpening = (line: string): string => {
  const shown = clipped(line, DESCRIPTION_ABOVE_FOLD_CHARS);
  return shown.length < line.length ? `${shown}…` : line.replace(/\.$/, '');
};

const saysTooLittle = (line: string): boolean =>
  !isUnsegmented(line) && tokenize(line).length < DESCRIPTION_HOOK_MIN_WORDS;

const frequencyScore = (count: number): number =>
  KEYWORD_FREQUENCY_BANDS.find((band) => count >= band.min)?.score ?? 0;

const coverageShareScore = (share: number): number =>
  COVERAGE_SHARE_BANDS.find((band) => share >= band.min)?.score ??
  round1((share / 0.25) * 4);

const descriptionKeywordChecks = (context: AuditContext): RubricCheck[] => {
  const priority = listingTargets(context);
  const sample = priority.slice(0, DESCRIPTION_COVERAGE_SAMPLE);
  const missing = sample.filter(
    (keyword) => !coversPhrase(context.description, keyword.text),
  );
  const share =
    sample.length === 0 ? 0 : (sample.length - missing.length) / sample.length;
  const top = priority.find((keyword) => keyword.bucket === 'primary') ?? null;
  const mentions = top ? countPhrase(context.description, top.text) : 0;
  const aboveFold =
    top !== null &&
    coversPhrase(
      context.description.slice(0, DESCRIPTION_ABOVE_FOLD_CHARS),
      top.text,
    );

  return [
    check({
      id: 'description-keyword-coverage',
      label: 'Priority keywords covered',
      source: 'keywords',
      weight: 3,
      score: sample.length === 0 ? null : coverageShareScore(share),
      detail:
        sample.length === 0
          ? 'No priority keywords tracked to look for.'
          : `${sample.length - missing.length} of ${sample.length} priority keywords appear in the description.`,
      unlock: KEYWORDS_UNLOCK,
      advice: missing[0]
        ? {
            title: `Cover \u201c${missing[0].text}\u201d in your full description`,
            fix: `Google Play indexes the full description. Missing: ${quoteList(
              missing.map((keyword) => keyword.text),
              5,
            )}.`,
          }
        : null,
    }),
    check({
      id: 'description-keyword-frequency',
      label: 'Top keyword frequency',
      source: 'keywords',
      weight: 2,
      score: top === null ? null : frequencyScore(mentions),
      detail:
        top === null
          ? 'No primary keyword tracked to count.'
          : `\u201c${top.text}\u201d appears ${counted(mentions, 'time')} in the description.`,
      unlock: KEYWORDS_UNLOCK,
      advice:
        top === null
          ? null
          : mentions >= 10
            ? {
                title: `Use \u201c${top.text}\u201d less often`,
                fix: `It appears ${mentions} times; repetition beyond natural use reads as stuffing.`,
              }
            : mentions < 3
              ? {
                  title: `Mention \u201c${top.text}\u201d three to five times`,
                  fix: `It appears ${counted(mentions, 'time')} in the full description.`,
                }
              : null,
    }),
    check({
      id: 'description-above-fold',
      label: 'Top keyword above the fold',
      source: 'keywords',
      weight: 2,
      score: top === null ? null : aboveFold ? 10 : 0,
      detail:
        top === null
          ? 'No primary keyword tracked to look for.'
          : aboveFold
            ? `\u201c${top.text}\u201d appears in the first ${DESCRIPTION_ABOVE_FOLD_CHARS} characters.`
            : `\u201c${top.text}\u201d is missing from the first ${DESCRIPTION_ABOVE_FOLD_CHARS} characters.`,
      unlock: KEYWORDS_UNLOCK,
      advice: top
        ? {
            title: `Mention \u201c${top.text}\u201d in the first ${DESCRIPTION_ABOVE_FOLD_CHARS} characters`,
            fix: 'That is the part of the description Google Play shows before it is expanded.',
          }
        : null,
    }),
  ];
};

export const descriptionChecks = (context: AuditContext): RubricCheck[] => {
  const play = context.store === Store.GOOGLE_PLAY;
  const limit = STORE_FIELD_LIMITS[context.store].description!.limit;
  const issues = lintDescription(context.description, limit, context.languages);
  const empty = context.description.trim().length === 0;
  const has = (rule: string): boolean =>
    issues.some((issue) => issue.rule === rule);
  const opening = firstLine(context.description);

  const hook = check({
    id: 'description-hook',
    label: 'Strong opening hook',
    source: 'store',
    weight: play ? 1 : 2,
    heuristic: true,
    score: empty ? 0 : has('weak-hook') ? 3 : saysTooLittle(opening) ? 6 : 10,
    detail: empty
      ? 'No description found.'
      : `The description opens with \u201c${quotedOpening(opening)}\u201d.`,
    advice: {
      title: 'Open your description with the benefit',
      fix: `It starts with \u201c${clipped(context.description, DESCRIPTION_HOOK_QUOTED_CHARS)}\u201d. Only the first lines show before \u201cmore\u201d, so lead with what the user gets.`,
    },
  });

  const readable =
    empty || readsAsEnglish(context.description, context.languages);
  const conversion = CONVERSION_CHECKS.filter(
    ({ englishOnly }) => readable || !englishOnly,
  ).map((definition) =>
    check({
      id: definition.id,
      label: definition.label,
      source: 'store',
      weight: definition.weight,
      heuristic: true,
      score: empty ? 0 : has(definition.rule) ? 4 : 10,
      detail: definition.detail,
      advice: definition.advice,
    }),
  );

  return play
    ? [hook, ...conversion, ...descriptionKeywordChecks(context)]
    : [hook, ...conversion];
};

export const shortDescriptionChecks = (
  context: AuditContext,
): RubricCheck[] => {
  const summary = context.summary ?? '';
  const empty = summary.trim().length === 0;
  const summaryChars = countChars(summary);
  const priority = listingTargets(context).slice(0, COVERAGE_SAMPLE);
  const missing = priority.filter(
    (keyword) => !coversPhrase(summary, keyword.text),
  );
  const covered = priority.length - missing.length;
  const target = adviceTarget(context, 'shortDescription', missing);
  const issues = lintShortDescription(summary, lintContext(context));
  const repetition = issues.filter(
    (issue) => issue.rule === 'repeats-title-word',
  );
  const policy = issues.filter(
    (issue) => issue.severity === 'error' && POLICY_RULES.includes(issue.rule),
  );

  const checks: RubricCheck[] = [
    check({
      id: 'short-description-keyword',
      label: 'Priority keywords present',
      source: 'keywords',
      weight: 3,
      score: priority.length === 0 ? null : empty ? 0 : coverageScore(covered),
      detail:
        priority.length === 0
          ? 'No priority keywords tracked to look for.'
          : `${covered} of ${priority.length} priority keywords appear in the short description.`,
      unlock: KEYWORDS_UNLOCK,
      advice: target
        ? {
            title: `Add ${wordsToWrite(target)} to your short description`,
            fix: `Google Play indexes the ${SHORT_DESCRIPTION_LIMIT} character short description right after the title. Work ${wordsToWrite(target)} in naturally.`,
          }
        : null,
    }),
    check({
      id: 'short-description-length',
      label: 'Character usage',
      source: 'store',
      weight: 2,
      score: charUsageScore(
        summaryChars,
        SHORT_DESCRIPTION_FULL_CHARS,
        SHORT_DESCRIPTION_PARTIAL_CHARS,
      ),
      detail: `${summaryChars} of ${SHORT_DESCRIPTION_LIMIT} characters used.`,
      advice: empty
        ? {
            title: 'Write a short description',
            fix: 'It is the first line shoppers read under your title and an indexed field.',
          }
        : {
            title: `Use the ${SHORT_DESCRIPTION_LIMIT - summaryChars} unused short description characters`,
            fix: 'Pair a benefit with a priority keyword; Google Play indexes every character.',
          },
    }),
  ];

  if (empty) {
    return checks;
  }

  const repeated = repetition[0]?.offendingText ?? null;
  const term = policy[0]?.offendingText ?? null;
  return [
    ...checks,
    check({
      id: 'short-description-no-repetition',
      label: 'No repetition of the title',
      source: 'store',
      weight: 1,
      heuristic: true,
      score: lintScore(repetition),
      detail: repeatDetail(repetition.length),
      advice: repeated
        ? {
            title: `Replace “${repeated}” in your short description`,
            fix: `“${repeated}” is already in your title; use the space for another keyword.`,
          }
        : null,
    }),
    check({
      id: 'short-description-policy',
      label: 'Store policy',
      source: 'store',
      weight: 2,
      heuristic: true,
      score: lintScore(policy),
      detail:
        policy.length === 0
          ? 'No claims or calls to action found.'
          : foundDetail(policy.length, 'policy issue'),
      advice: term
        ? {
            title: `Remove “${term}” from your short description`,
            fix: `Google Play does not allow claims or calls to action such as “${term}” in the short description.`,
          }
        : null,
    }),
  ];
};
