import { SPACELESS_SCRIPTS } from './text-scripts';

export const APOSTROPHE = String.raw`['\u2019\u02BC\u00B4\uFF07]`;
const LATIN_OR_DIGIT = String.raw`[\p{Script=Latin}\p{N}]`;
const WORD_END = String.raw`(?![\p{L}\p{N}])`;
const NUMBER_JOINER = String.raw`[.,:/\u00A0\u2007\u2009\u202F'\u2019\uFF0C\uFF0E\uFF0F\u066B\u066C]`;

const NEGATED_AUXILIARY = new RegExp(
  String.raw`(?<![\p{L}\p{N}])\p{L}+n${APOSTROPHE}t${WORD_END}`,
  'giu',
);
const CONTRACTION_SUFFIX = new RegExp(
  String.raw`(?<=\p{L})${APOSTROPHE}(?:ll|re|ve|[sdm])${WORD_END}`,
  'giu',
);

const ADDRESS_END = String.raw`,;)\]}>"'\u2019\u201D\u00BB`;

export const WEB_ADDRESS = new RegExp(
  String.raw`(?<!${LATIN_OR_DIGIT})(?:https?://|www\.)[^\s${SPACELESS_SCRIPTS}${ADDRESS_END}]+`,
  'giu',
);

const UNIT = String.raw`(?:${LATIN_OR_DIGIT}{1,3}(?!${LATIN_OR_DIGIT}))?`;

const SENTENCE_END = String.raw`[:.,|&!?;\n\r\u00A1\u00BF\u037E\u0387\u060C\u061B\u061F\u0964\u0965\u2022\u2026\u3001\u3002\uFF01\uFF06\uFF0C\uFF0E\uFF1A\uFF1B\uFF1F\uFF5C]`;
const SPACED_DASH = String.raw`\s[-\u2013\u2014]\s`;
const MIDDLE_DOT = String.raw`(?<![\p{L}\p{M}])\u00B7|\u00B7(?!\p{L})`;

const SEGMENT_SEPARATORS = new RegExp(
  String.raw`${SENTENCE_END}|${SPACED_DASH}|${MIDDLE_DOT}|(?<!${LATIN_OR_DIGIT})\p{Nd}+(?:${NUMBER_JOINER}\p{Nd}+)+${UNIT}`,
  'u',
);

const withoutNoise = (text: string): string =>
  text
    .replace(WEB_ADDRESS, '.')
    .replace(NEGATED_AUXILIARY, ' ')
    .replace(CONTRACTION_SUFFIX, '');

export const listingSegments = (text: string): string[] =>
  withoutNoise(text).split(SEGMENT_SEPARATORS);

const joinedAuxiliary = (word: string): string =>
  `${word.slice(0, -2)}${word.slice(-1)}`;

export const reviewSegments = (text: string): string[] =>
  listingSegments(text.replace(NEGATED_AUXILIARY, joinedAuxiliary));
