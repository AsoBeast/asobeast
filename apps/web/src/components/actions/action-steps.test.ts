import {
  ACTION_RULES,
  type ActionItem,
  type ActionPlacement,
} from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import { ACTIONS } from "../../../e2e/fixtures.mts";
import { actionSteps, CONFIRMATION_STEP } from "./action-steps";
import { actionItem } from "./action-test-item";

const LONG_KEYWORD =
  "pomodoro timer for deep focus sessions and study breaks with ambient sounds";

const COVERED_STEP =
  "AsoBeast confirms the fix when your listing holds the keyword";
const HELD_AGAIN_STEP =
  "AsoBeast confirms the fix when the keyword is back at the position it held";

const WITH_EVIDENCE = ACTIONS.filter((item) => item.evidence !== null);

const onStore = (item: ActionItem, store: ActionItem["scope"]["store"]) => ({
  ...item,
  scope: { ...item.scope, store },
});

describe("actionSteps", () => {
  it("covers every rule with a fixture", () => {
    expect(new Set(WITH_EVIDENCE.map((item) => item.rule))).toEqual(
      new Set(ACTION_RULES),
    );
  });

  it.each(WITH_EVIDENCE.map((item) => [item.id, item] as const))(
    "gives %s at least two steps before the confirmation with the confirmation",
    (_id, item) => {
      const steps = actionSteps(item);

      expect(steps.length).toBeGreaterThanOrEqual(3);
      expect(steps.at(-1)).toMatch(/^AsoBeast /);
    },
  );

  it("never mentions the subtitle or the keyword field on Google Play", () => {
    for (const item of WITH_EVIDENCE) {
      const text = actionSteps(onStore(item, "GOOGLE_PLAY")).join(" ");

      expect(text).not.toMatch(/subtitle|keyword field/i);
    }
  });

  it("offers the keyword field room only when there is some", () => {
    const uncovered = ACTIONS.find((item) => item.id === "act-uncovered")!;
    const evidence = uncovered.evidence!;
    if (evidence.rule !== "keyword.add_uncovered") throw new Error("fixture");

    expect(actionSteps(uncovered)[1]).toBe(
      'Put "habit tracker" in the subtitle, or in the keyword field (18 characters free)',
    );
    expect(
      actionSteps({
        ...uncovered,
        evidence: { ...evidence, keywordFieldCharsFree: 0 },
      })[1],
    ).toBe('Put "habit tracker" in the subtitle, or in the keyword field');
  });

  it("moves a keyword near the top 10 into a strong field on each store", () => {
    const push = ACTIONS.find((item) => item.id === "act-push")!;
    const confirmation =
      "AsoBeast confirms the fix when the keyword reaches the top 10 or your strongest fields hold it";

    expect(actionSteps(push)).toEqual([
      `Move "${LONG_KEYWORD}" into the subtitle or the title`,
      "Keep the words together and in this order",
      "Ship it with your next release",
      confirmation,
    ]);
    expect(actionSteps(onStore(push, "GOOGLE_PLAY"))).toEqual([
      `Add "${LONG_KEYWORD}" to the title or the short description`,
      "Keep the words together and in this order",
      "Publish the listing change in Play Console",
      confirmation,
    ]);
    expect(actionSteps(push)).not.toContain(CONFIRMATION_STEP);
  });

  describe("on a keyword action with placements", () => {
    const uncovered = ACTIONS.find((item) => item.id === "act-uncovered")!;
    const push = ACTIONS.find((item) => item.id === "act-push")!;
    const evidence = uncovered.evidence!;
    const pushEvidence = push.evidence!;
    if (evidence.rule !== "keyword.add_uncovered") throw new Error("fixture");
    if (pushEvidence.rule !== "keyword.push_to_top10") {
      throw new Error("fixture");
    }
    const room = { needs: 9, free: 60, room: true };
    const placed = (
      keywordText: string,
      store: ActionItem["scope"]["store"],
      placements: ActionPlacement[],
    ): ActionItem => ({
      ...uncovered,
      scope: { ...uncovered.scope, keywordText, store },
      evidence: { ...evidence, placements },
    });

    it("names the one field a Play keyword goes into", () => {
      expect(
        actionSteps(
          placed("free vpn", "GOOGLE_PLAY", [
            { field: "description", words: "free vpn", ...room },
          ]),
        ),
      ).toEqual([
        "Open the metadata workbench",
        'Add "free vpn" to the full description',
        "Publish the listing change in Play Console",
        COVERED_STEP,
      ]);
    });

    it("offers each field the action chose", () => {
      expect(
        actionSteps(
          placed("photo editor", "GOOGLE_PLAY", [
            { field: "shortDescription", words: "photo editor", ...room },
            { field: "description", words: "photo editor", ...room },
          ]),
        )[1],
      ).toBe(
        'Add "photo editor" to the short description, or to the full description',
      );
    });

    it("names the missing words on the App Store", () => {
      expect(
        actionSteps(
          placed("photo editor", "APP_STORE", [
            { field: "subtitle", words: "editor", ...room },
          ]),
        ),
      ).toEqual([
        "Open the metadata workbench",
        'Add "editor" to the subtitle ("photo" is already in your listing)',
        "Ship the change with your next release",
        COVERED_STEP,
      ]);
    });

    it("says what the words need when the field is full", () => {
      expect(
        actionSteps(
          placed("photo editor", "APP_STORE", [
            {
              field: "subtitle",
              words: "editor",
              needs: 10,
              free: 2,
              room: false,
            },
          ]),
        ).slice(1, 3),
      ).toEqual([
        'Add "editor" to the subtitle ("photo" is already in your listing)',
        "It needs 10 characters and 2 are free: replace weaker words",
      ]);
    });

    it("offers only the fields that fit when one does", () => {
      expect(
        actionSteps(
          placed("photo editor", "APP_STORE", [
            { field: "keywordField", words: "photo,editor", ...room },
            {
              field: "subtitle",
              words: "photo editor",
              needs: 13,
              free: 1,
              room: false,
            },
          ]),
        ).slice(1, 3),
      ).toEqual([
        'Add "photo editor" to the keyword field',
        "Ship the change with your next release",
      ]);
    });

    it("asks to make the other keyword changes first when this one shares their words", () => {
      expect(
        actionSteps({
          ...placed("night sky", "GOOGLE_PLAY", []),
          evidence: { ...evidence, blockedBy: ["repeats-planned-words"] },
        })[0],
      ).toBe(
        'Make the other keyword changes first: "night sky" shares words with them, so AsoBeast places it once they are live',
      );
    });

    it("says why a held Play keyword fits no field", () => {
      expect(
        actionSteps({
          ...placed("free vpn", "GOOGLE_PLAY", []),
          evidence: { ...evidence, blockedBy: ["policy-term"] },
        }),
      ).toEqual([
        'No field takes "free vpn" cleanly (a store policy term); keep tracking it as it is or pause it',
      ]);
    });

    it("never offers a price word to a title, a subtitle or a keyword field", () => {
      expect(
        actionSteps({
          ...placed("vpn gratuit", "APP_STORE", []),
          evidence: { ...evidence, blockedBy: ["price-term"] },
        })[0],
      ).toBe(
        'No field takes "vpn gratuit" cleanly (a word about the price); keep tracking it as it is or pause it',
      );
    });

    it("never offers a promise of no ads to an app that shows them", () => {
      expect(
        actionSteps({
          ...placed("free sudoku no ads", "GOOGLE_PLAY", []),
          evidence: { ...evidence, blockedBy: ["ads-claim"] },
        })[0],
      ).toBe(
        'No field takes "free sudoku no ads" cleanly (a promise of no ads that your store page does not confirm); keep tracking it as it is or pause it',
      );
    });

    it("asks for a second look when the field is written in another script", () => {
      const [, step] = actionSteps({
        ...placed("თარჯიმანი", "GOOGLE_PLAY", [
          {
            field: "description",
            words: "თარჯიმანი",
            needs: 10,
            free: 400,
            room: true,
            otherScript: true,
          },
        ]),
      });

      expect(step).toBe(
        'Add "თარჯიმანი" to the full description. The text around it is in another script, so add it only if people in this market read both',
      );
    });

    it("asks whether a possible brand is another app's name", () => {
      const steps = [
        'See which apps lead the search for "obsidian": one of the first three may use it, or a part of it, as its name',
        "If it holds another app's name, set the keyword's type to Competitor brand on the keywords page, and keep it out of your listing",
        "If it does not, set its type to Generic, or to Own brand when it names your own app, and leave this action open: the next daily run judges the keyword again",
      ];

      expect(
        actionSteps({
          ...placed("obsidian", "APP_STORE", []),
          evidence: { ...evidence, blockedBy: ["possible-brand"] },
        }),
      ).toEqual(steps);
      expect(
        actionSteps({
          ...push,
          scope: { ...push.scope, keywordText: "obsidian" },
          evidence: { ...pushEvidence, blockedBy: ["possible-brand"] },
        }),
      ).toEqual(steps);
    });

    it.each([
      ["APP_STORE", "title and subtitle"],
      ["GOOGLE_PLAY", "title and short description"],
    ] as const)(
      "says which %s fields cannot take a keyword another field holds",
      (store, fields) => {
        expect(
          actionSteps({
            ...push,
            scope: { ...push.scope, keywordText: "quiz no ads", store },
            evidence: { ...pushEvidence, blockedBy: ["ads-claim"] },
          })[0],
        ).toBe(
          `Your ${fields} cannot take "quiz no ads" cleanly (a promise of no ads that your store page does not confirm); keep tracking it as it is or pause it`,
        );
      },
    );

    it("asks to wait while the keyword's move is not live", () => {
      expect(
        actionSteps({
          ...placed("habit tracker", "APP_STORE", []),
          evidence: { ...evidence, blockedBy: ["move-unreleased"] },
        }),
      ).toEqual([
        'Wait for the listing change that moves "habit tracker" out of the keyword field to go live; AsoBeast can advise it again if the change never goes out and the keyword still needs it',
      ]);
    });

    it("names every reason a held App Store keyword fits no field", () => {
      expect(
        actionSteps({
          ...placed("photo editor", "APP_STORE", []),
          evidence: {
            ...evidence,
            blockedBy: ["contains-generic-word", "repeats-title-word"],
          },
        })[0],
      ).toBe(
        'No field takes "photo editor" cleanly (a word the App Store ignores and words already in your title); keep tracking it as it is or pause it',
      );
    });

    it("takes the moved words out of the keyword field", () => {
      const pushed = (placement: ActionPlacement): ActionItem => ({
        ...push,
        scope: { ...push.scope, keywordText: "habit tracker" },
        evidence: { ...pushEvidence, placements: [placement] },
      });
      const subtitle = {
        field: "subtitle" as const,
        words: "habit tracker",
        ...room,
      };

      expect(
        actionSteps(
          pushed({
            ...subtitle,
            removes: { field: "keywordField", words: "habit,tracker" },
          }),
        ).slice(0, 2),
      ).toEqual([
        'Add "habit tracker" to the subtitle',
        'Then take "habit" and "tracker" out of the keyword field, so it does not repeat the subtitle',
      ]);
      expect(actionSteps(pushed(subtitle))).toEqual([
        'Add "habit tracker" to the subtitle',
        "Keep the words together and in this order",
        "Ship it with your next release",
        actionSteps(push).at(-1),
      ]);
    });

    it("names every field it offers when it takes the moved words out", () => {
      const removes = { field: "keywordField" as const, words: "habit" };
      const full = { needs: 6, free: 0, room: false };
      expect(
        actionSteps({
          ...push,
          scope: { ...push.scope, keywordText: "habit tracker" },
          evidence: {
            ...pushEvidence,
            placements: [
              { field: "subtitle", words: "habit", ...full, removes },
              { field: "title", words: "habit", ...full, removes },
            ],
          },
        }).slice(0, 2),
      ).toEqual([
        'Add "habit" to the subtitle, or to the title ("tracker" is already in your listing)',
        'Then take "habit" out of the keyword field, so it does not repeat the subtitle or the title',
      ]);
    });

    it("moves a keyword near the top 10 into the field the action chose", () => {
      expect(
        actionSteps({
          ...push,
          scope: {
            ...push.scope,
            keywordText: "best photo editor",
            store: "GOOGLE_PLAY",
          },
          evidence: {
            ...pushEvidence,
            placements: [
              { field: "title", words: "best photo editor", ...room },
            ],
          },
        }),
      ).toEqual([
        'Add "best photo editor" to the title',
        "Keep the words together and in this order",
        "Publish the listing change in Play Console",
        "AsoBeast confirms the fix when the keyword reaches the top 10 or your strongest fields hold it",
      ]);
    });

    it.each([
      [
        "keyword.add_uncovered",
        uncovered,
        'Wait until the rankings for "habit tracker" settle before changing your listing',
      ],
      [
        "keyword.push_to_top10",
        push,
        `Wait until the rankings for "${LONG_KEYWORD}" settle before changing your listing`,
      ],
    ] as const)(
      "tells the owner to wait on a held %s action",
      (_rule, item, step) => {
        expect(
          actionSteps({
            ...item,
            evidence: {
              ...item.evidence!,
              placements: [{ field: "subtitle", words: "habit", ...room }],
              heldBy: "serp.hold_volatile",
            } as ActionItem["evidence"],
          }),
        ).toEqual([step, actionSteps(item).at(-1)]);
      },
    );

    it("keeps today's steps for an action opened before placements", () => {
      expect(actionSteps(uncovered)).toEqual([
        "Open the metadata workbench",
        'Put "habit tracker" in the subtitle, or in the keyword field (18 characters free)',
        "Ship the change with your next release",
        COVERED_STEP,
      ]);
    });
  });

  describe("on a defend action", () => {
    const defend = ACTIONS.find((item) => item.id === "act-defend")!;
    const evidence = defend.evidence!;
    if (evidence.rule !== "keyword.defend") throw new Error("fixture");
    const brand = {
      ...defend,
      evidence: { ...evidence, competitorBrand: true as const },
    };

    it.each(["APP_STORE", "GOOGLE_PLAY"] as const)(
      "never tells the owner to strengthen a competitor brand on %s",
      (store) => {
        const steps = actionSteps(onStore(brand, store));

        expect(steps).toEqual([
          'See who entered the top 10 for "streak counter"',
          `"streak counter" is a competitor's brand, so it stays out of your listing`,
          HELD_AGAIN_STEP,
        ]);
        expect(steps.join(" ")).not.toMatch(/Strengthen|Compare their/);
      },
    );

    it.each(["APP_STORE", "GOOGLE_PLAY"] as const)(
      "asks whether a possible brand is another app's name on %s",
      (store) => {
        const possible = {
          ...defend,
          evidence: { ...evidence, possibleBrand: true as const },
        };
        const steps = actionSteps(onStore(possible, store));

        expect(steps).toEqual([
          'See who entered the top 10 for "streak counter"',
          `Check whether "streak counter" holds another app's name and set its type on the keywords page; keep it out of your listing until you know`,
          HELD_AGAIN_STEP,
        ]);
      },
    );

    it.each([
      ["APP_STORE", "title and subtitle"],
      ["GOOGLE_PLAY", "title and short description"],
    ] as const)(
      "never tells the owner to strengthen a price word on %s",
      (store, fields) => {
        const priced = {
          ...defend,
          scope: { ...defend.scope, keywordText: "timer gratis" },
        };

        expect(actionSteps(onStore(priced, store))).toEqual([
          'See who entered the top 10 for "timer gratis"',
          `"timer gratis" names the price, which the store does not allow in your ${fields}`,
          HELD_AGAIN_STEP,
        ]);
      },
    );

    it("keeps the three defend steps for any other keyword", () => {
      expect(actionSteps(defend)).toEqual([
        'See who entered the top 10 for "streak counter"',
        "Compare their title and subtitle with yours",
        'Strengthen "streak counter" in your strongest field if the position matters',
        HELD_AGAIN_STEP,
      ]);
      expect(actionSteps(onStore(defend, "GOOGLE_PLAY"))[1]).toBe(
        "Compare their title and short description with yours",
      );
    });
  });

  it("turns each text problem into a step before shipping the fix", () => {
    const lint = ACTIONS.find((item) => item.id === "act-lint")!;
    const evidence = lint.evidence!;
    if (evidence.rule !== "metadata.fix_lint") throw new Error("fixture");
    const emoji = {
      rule: "emoji",
      message: "Emoji are not allowed in the title.",
      offendingText: "🔥",
    };

    expect(
      actionSteps({
        ...lint,
        evidence: { ...evidence, issues: [...evidence.issues, emoji] },
      }),
    ).toEqual([
      "Exceeds the 30 character limit (34).",
      "Emoji are not allowed in the title.",
      "Save and ship the listing change",
      CONFIRMATION_STEP,
    ]);
  });

  it.each([
    [
      "subtitle",
      "repeats-title-word",
      '"focus" already appears in the title. Replace it in the subtitle only if the text still reads well without it',
    ],
    [
      "keywordField",
      "repeats-title-word",
      '"focus" already appears in the title. Take it out of the keyword field',
    ],
  ] as const)(
    "says what to do with a repeated word in the %s",
    (field, rule, step) => {
      const lint = ACTIONS.find((item) => item.id === "act-lint")!;
      const evidence = lint.evidence!;
      if (evidence.rule !== "metadata.fix_lint") throw new Error("fixture");
      const repeat = {
        rule,
        message: '"focus" already appears in the title.',
        offendingText: "focus",
      };

      expect(
        actionSteps({
          ...lint,
          evidence: { ...evidence, field, issues: [repeat] },
        })[0],
      ).toBe(step);
    },
  );

  it("sends unanswered Play reviews to the reply composer", () => {
    const reply = ACTIONS.find((item) => item.id === "act-reply")!;

    expect(actionSteps(reply)).toEqual([
      "Open the reviews that need a reply, lowest first",
      "Draft or write each reply, copy it and paste it in Play Console",
      "Mark the review as replied; AsoBeast also sees the reply on the store the next day",
      "AsoBeast confirms the fix when the low reviews it found have a reply",
    ]);
  });

  it("sends a review theme to the reviews page to reply", () => {
    const theme = ACTIONS.find((item) => item.id === "act-reviews")!;

    expect(actionSteps(theme)).toEqual([
      'Read the low reviews that mention "crashes on launch"',
      "Check what changed in version 4.2.0",
      "Reply from the reviews page where a fix is coming",
      "AsoBeast never confirms this fix by itself, because a complaint nobody repeats is not proof that it was fixed",
    ]);
  });

  it("sends a rating decline to the reviews page to reply", () => {
    const decline = ACTIONS.find((item) => item.id === "act-decline")!;

    expect(actionSteps(decline)).toEqual([
      "Read the recent low reviews",
      "Check what changed in version 4.2.0",
      "Reply from the reviews page where a fix is on its way",
      CONFIRMATION_STEP,
    ]);
  });

  it("confirms a stale listing fix once the store shows the update", () => {
    const stale = ACTIONS.find((item) => item.id === "act-stale")!;

    expect(actionSteps(stale)).toEqual([
      "Plan a release, even a small one",
      "Write release notes that say what changed",
      "AsoBeast confirms the fix when the store shows the new update",
    ]);
  });

  it("turns each failing audit check into a step, in order", () => {
    const audit = ACTIONS.find((item) => item.id === "act-audit")!;
    const evidence = audit.evidence!;
    if (evidence.rule !== "audit.fix_factor") throw new Error("fixture");
    const check = { id: "c", status: "warn" as const, score: 5 };

    expect(
      actionSteps({
        ...audit,
        evidence: {
          ...evidence,
          failingChecks: [
            { ...check, label: "Screenshot count" },
            { ...check, label: "Captions" },
          ],
        },
      }),
    ).toEqual([
      "Open the audit for Screenshots",
      "Fix: Screenshot count",
      "Fix: Captions",
      CONFIRMATION_STEP,
    ]);
  });

  it("falls back to the rule title for degraded evidence", () => {
    expect(actionSteps(actionItem())).toEqual([
      "Add a high-opportunity keyword to your metadata",
      COVERED_STEP,
    ]);
  });
});
