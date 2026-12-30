import {
  ACTION_RULE_TITLES,
  asksPossibleBrand,
  namesPrice,
} from "@asobeast/shared";
import type {
  ActionEvidence,
  ActionItem,
  ActionPlacement,
  ActionRule,
  KeywordAddUncoveredEvidence,
  KeywordDefendEvidence,
  KeywordHoldRule,
  KeywordPushToTop10Evidence,
  MetadataField,
  MetadataFixLintIssue,
  PlacementBlock,
  Store,
} from "@asobeast/shared";
import { formatCountry, formatDay } from "@/lib/format";
import { isRepeatRule } from "@/components/metadata/draft/repeated-words";
import { takesNoField } from "./action-waiting";
import { changedFields } from "./action-headline";
import {
  addsEveryWord,
  blockedStep,
  brandCheckSteps,
  FIELD_NAME,
  heldStep,
  placementStep,
  removalStep,
  roomNote,
} from "./placement-copy";

export const CONFIRMATION_STEP =
  "AsoBeast confirms the fix when this recommendation stops firing";

const RULE_CONFIRMATION: Partial<Record<ActionRule, string>> = {
  "keyword.add_uncovered":
    "AsoBeast confirms the fix when your listing holds the keyword",
  "keyword.defend":
    "AsoBeast confirms the fix when the keyword is back at the position it held",
  "keyword.push_to_top10":
    "AsoBeast confirms the fix when the keyword reaches the top 10 or your strongest fields hold it",
  "reviews.investigate_theme":
    "AsoBeast never confirms this fix by itself, because a complaint nobody repeats is not proof that it was fixed",
  "reviews.reply_negative":
    "AsoBeast confirms the fix when the low reviews it found have a reply",
  "listing.ship_update":
    "AsoBeast confirms the fix when the store shows the new update",
  "conversion.investigate_drop":
    "AsoBeast confirms the fix when Get taps recover against page views",
  "listing.cpp_underperforms":
    "AsoBeast confirms the fix when the page converts within four fifths of the default",
};

const confirmationStep = (rule: ActionRule): string =>
  RULE_CONFIRMATION[rule] ?? CONFIRMATION_STEP;

const STORE_CONSOLE: Record<Store, string> = {
  APP_STORE: "App Store Connect",
  GOOGLE_PLAY: "Play Console",
};

const STRONG_FIELDS: Record<Store, string> = {
  APP_STORE: "title and subtitle",
  GOOGLE_PLAY: "title and short description",
};

interface KeywordAdvice {
  placements?: ActionPlacement[];
  blockedBy?: PlacementBlock[];
  heldBy?: KeywordHoldRule;
}

const PUBLISH_STEP: Record<Store, string> = {
  APP_STORE: "Ship the change with your next release",
  GOOGLE_PLAY: "Publish the listing change in Play Console",
};

const TOGETHER_STEP = "Keep the words together and in this order";

const isAdvised = (advice: KeywordAdvice): boolean =>
  advice.placements !== undefined ||
  advice.blockedBy !== undefined ||
  advice.heldBy !== undefined;

function placementLines(
  keywordText: string,
  placements: readonly ActionPlacement[],
): string[] {
  const fitting = placements.filter((placement) => placement.room);
  const offered = fitting.length > 0 ? fitting : placements;
  const moving = offered.filter((placement) => placement.removes);
  const removes = moving[0]?.removes;
  const note = roomNote(offered[0]);
  return [
    placementStep(keywordText, offered),
    ...(removes
      ? [
          removalStep(
            removes,
            moving.map((placement) => placement.field),
          ),
        ]
      : []),
    ...(note ? [note] : []),
  ];
}

function advisedSteps(
  keywordText: string,
  advice: KeywordAdvice,
  stepsFor: (placements: readonly ActionPlacement[]) => string[],
  judgedFields?: string,
): string[] {
  if (advice.heldBy) return [heldStep(keywordText, advice.heldBy)];
  const placements = advice.placements ?? [];
  return placements.length > 0
    ? stepsFor(placements)
    : [blockedStep(keywordText, advice.blockedBy ?? [], judgedFields)];
}

function legacyAddKeywordSteps(
  keyword: string,
  store: Store,
  charsFree: number | null,
): string[] {
  if (store === "GOOGLE_PLAY") {
    return [
      "Open the metadata workbench",
      `Add ${keyword} to the title or the short description`,
      "Use it naturally in the full description",
      "Publish the listing change in Play Console",
    ];
  }
  const room =
    charsFree !== null && charsFree > 0
      ? ` (${charsFree} characters free)`
      : "";
  return [
    "Open the metadata workbench",
    `Put ${keyword} in the subtitle, or in the keyword field${room}`,
    "Ship the change with your next release",
  ];
}

function addKeywordSteps(
  keyword: string,
  keywordText: string | null,
  store: Store,
  evidence: KeywordAddUncoveredEvidence,
): string[] {
  if (keywordText === null || !isAdvised(evidence)) {
    return legacyAddKeywordSteps(
      keyword,
      store,
      evidence.keywordFieldCharsFree,
    );
  }
  return advisedSteps(keywordText, evidence, (placements) => [
    "Open the metadata workbench",
    ...placementLines(keywordText, placements),
    PUBLISH_STEP[store],
  ]);
}

function legacyPushSteps(keyword: string, store: Store): string[] {
  return store === "GOOGLE_PLAY"
    ? [
        `Add ${keyword} to the title or the short description`,
        TOGETHER_STEP,
        "Publish the listing change in Play Console",
      ]
    : [
        `Move ${keyword} into the subtitle or the title`,
        TOGETHER_STEP,
        "Ship it with your next release",
      ];
}

function pushSteps(
  keyword: string,
  keywordText: string | null,
  store: Store,
  evidence: KeywordPushToTop10Evidence,
): string[] {
  if (keywordText === null || !isAdvised(evidence)) {
    return legacyPushSteps(keyword, store);
  }
  return advisedSteps(
    keywordText,
    evidence,
    (placements) => [
      ...placementLines(keywordText, placements),
      ...(addsEveryWord(keywordText, placements[0]) ? [TOGETHER_STEP] : []),
      store === "GOOGLE_PLAY"
        ? PUBLISH_STEP.GOOGLE_PLAY
        : "Ship it with your next release",
    ],
    STRONG_FIELDS[store],
  );
}

function defendAdvice(
  keyword: string,
  { keywordText, store }: ActionItem["scope"],
  evidence: KeywordDefendEvidence,
): string[] {
  if (evidence.competitorBrand) {
    return [
      `${keyword} is a competitor's brand, so it stays out of your listing`,
    ];
  }
  if (evidence.possibleBrand) {
    return [
      `Check whether ${keyword} holds another app's name and set its type on the keywords page; keep it out of your listing until you know`,
    ];
  }
  if (keywordText !== null && namesPrice(keywordText)) {
    return [
      `${keyword} names the price, which the store does not allow in your ${STRONG_FIELDS[store]}`,
    ];
  }
  return [
    `Compare their ${STRONG_FIELDS[store]} with yours`,
    `Strengthen ${keyword} in your strongest field if the position matters`,
  ];
}

function ruleSteps(
  evidence: ActionEvidence,
  item: ActionItem,
  keyword: string,
): string[] {
  const { store, country } = item.scope;
  switch (evidence.rule) {
    case "keyword.add_uncovered":
      return addKeywordSteps(keyword, item.scope.keywordText, store, evidence);
    case "keyword.defend":
      return [
        `See who entered the top 10 for ${keyword}`,
        ...defendAdvice(keyword, item.scope, evidence),
      ];
    case "keyword.prune":
      return [
        `Check ${keyword} on the keyword monitor`,
        "Pause it to save a request a day, or keep it if it matters to you",
      ];
    case "rank.investigate_drop":
      return [
        `Open your listing changes around ${formatDay(evidence.changedAt)}`,
        "Compare the keywords that fell with the text you changed",
        "Revert or adjust the change if the drop persists",
      ];
    case "serp.hold_volatile":
      return [
        `Wait before changing metadata for ${keyword}`,
        "Recheck when the results settle",
      ];
    case "audit.fix_factor":
      return [
        `Open the audit for ${evidence.factorLabel}`,
        ...(evidence.failingChecks.length > 0
          ? evidence.failingChecks.map((check) => `Fix: ${check.label}`)
          : [`Work through the audit advice for ${evidence.factorLabel}`]),
      ];
    case "reviews.investigate_theme":
      return [
        `Read the low reviews that mention "${evidence.theme}"`,
        `Check what changed in version ${evidence.version ?? "the latest version"}`,
        "Reply from the reviews page where a fix is coming",
      ];
    case "market.improve_country":
      return [
        `Open the keyword monitor for ${formatCountry(country)}`,
        "Find keywords that rank at home but not here",
        "Consider localizing the listing for this storefront",
      ];
    case "keyword.push_to_top10":
      return pushSteps(keyword, item.scope.keywordText, store, evidence);
    case "rank.investigate_unexplained_drop":
      return [
        "Check the keyword monitor for the keywords that fell",
        "Look for competitor changes and new entrants in the same days",
        "Hold listing changes until you know the cause",
      ];
    case "competitor.investigate_overtake":
      return [
        `Compare their new ${changedFields(evidence.fields)} with yours`,
        "Decide whether the keywords they now target matter to you",
        "Strengthen your coverage of the keywords you want to keep",
      ];
    case "reviews.investigate_rating_decline":
      return [
        "Read the recent low reviews",
        `Check what changed in version ${evidence.latestVersion ?? "the latest version"}`,
        "Reply from the reviews page where a fix is on its way",
      ];
    case "reviews.reply_negative":
      return [
        "Open the reviews that need a reply, lowest first",
        `Draft or write each reply, copy it and paste it in ${STORE_CONSOLE[store]}`,
        "Mark the review as replied; AsoBeast also sees the reply on the store the next day",
      ];
    case "listing.ship_update":
      return [
        "Plan a release, even a small one",
        "Write release notes that say what changed",
      ];
    case "conversion.investigate_drop":
      return [
        "Compare the store funnel on the overview with the listing changes of the same days",
        "Check screenshots, the icon, ratings and the price people see on the product page",
        "Change one thing at a time and watch conversion for a week",
      ];
    case "listing.cpp_underperforms":
      return [
        `Open "${evidence.pageTitle}" in App Store Connect`,
        "Match its first screenshots to the promise of the keywords or ads that send traffic to it",
        "Or point that traffic at the default product page instead",
      ];
    case "metadata.fix_lint":
      return [
        ...evidence.issues.map((issue) => lintStep(issue, evidence.field)),
        "Save and ship the listing change",
      ];
    default: {
      const never: never = evidence;
      return never;
    }
  }
}

function lintStep(
  { rule, message }: MetadataFixLintIssue,
  field: MetadataField,
): string {
  if (!isRepeatRule(rule)) return message;
  return field === "keywordField"
    ? `${message} Take it out of the ${FIELD_NAME[field]}`
    : `${message} Replace it in the ${FIELD_NAME[field]} only if the text still reads well without it`;
}

export function actionSteps(item: ActionItem): string[] {
  if (item.evidence === null) {
    return [ACTION_RULE_TITLES[item.rule], confirmationStep(item.rule)];
  }
  const keyword = item.scope.keywordText
    ? `"${item.scope.keywordText}"`
    : "the keyword";
  if (item.scope.keywordText && asksPossibleBrand(item.evidence)) {
    return brandCheckSteps(item.scope.keywordText);
  }
  const steps = ruleSteps(item.evidence, item, keyword);
  return takesNoField(item) ? steps : [...steps, confirmationStep(item.rule)];
}
