import type { ActionPlacement } from "@asobeast/shared";
import { describe, expect, it } from "vitest";
import {
  addsEveryWord,
  blockedStep,
  removalStep,
  FIELD_NAME,
  heldStep,
  placementStep,
  roomNote,
} from "./placement-copy";

const placement = (
  overrides: Partial<ActionPlacement> = {},
): ActionPlacement => ({
  field: "description",
  words: "free vpn",
  needs: 9,
  free: 3000,
  room: true,
  ...overrides,
});

describe("FIELD_NAME", () => {
  it("names each field as a sentence names it", () => {
    expect(FIELD_NAME.description).toBe("full description");
    expect(FIELD_NAME.shortDescription).toBe("short description");
    expect(FIELD_NAME.keywordField).toBe("keyword field");
    expect(FIELD_NAME.title).toBe("title");
  });
});

describe("placementStep for words that need a joining word", () => {
  const subtitle = (words: string) => placement({ field: "subtitle", words });
  const keywordField = (words: string) =>
    placement({ field: "keywordField", words });

  it("never tells a person to write a phrase without its joining word", () => {
    expect(placementStep("to do list", [subtitle("do list")])).toBe(
      'Add the words "do" and "list" to the subtitle. In text people read, work them into a phrase that makes sense, such as "to do list" if it fits',
    );
    expect(placementStep("how to draw", [subtitle("how draw")])).toBe(
      'Add the words "how" and "draw" to the subtitle. In text people read, work them into a phrase that makes sense, such as "how to draw" if it fits',
    );
  });

  it("names the words apart when a word between them is already listed", () => {
    expect(
      placementStep("photo collage editor", [subtitle("photo editor")]),
    ).toBe(
      'Add the words "photo" and "editor" to the subtitle ("collage" is already in your listing). In text people read, work them into a phrase that makes sense',
    );
  });

  it("never leaves a lone joining word to stand by itself", () => {
    expect(placementStep("to do list", [subtitle("do")])).toBe(
      'Add "do" to the subtitle ("list" is already in your listing). In text people read, work it into a phrase that makes sense',
    );
    expect(placementStep("habit tracker", [subtitle("tracker")])).toBe(
      'Add "tracker" to the subtitle ("habit" is already in your listing)',
    );
    expect(placementStep("to do list", [keywordField("do")])).toBe(
      'Add "do" to the keyword field ("list" is already in your listing)',
    );
  });

  it("never offers a phrase that names the price", () => {
    expect(placementStep("draw to win free", [subtitle("draw win")])).toBe(
      'Add the words "draw" and "win" to the subtitle. In text people read, work them into a phrase that makes sense',
    );
  });

  it("asks for no phrase in the keyword field", () => {
    expect(placementStep("how to draw", [keywordField("how,draw")])).toBe(
      'Add "how draw" to the keyword field',
    );
  });
});

describe("placementStep", () => {
  it("names the one field the keyword goes into", () => {
    expect(placementStep("free vpn", [placement()])).toBe(
      'Add "free vpn" to the full description',
    );
  });

  it("offers every field in the order the action gives", () => {
    expect(
      placementStep("photo editor", [
        placement({ field: "shortDescription", words: "photo editor" }),
        placement({ words: "photo editor" }),
      ]),
    ).toBe(
      'Add "photo editor" to the short description, or to the full description',
    );
  });

  it("names only the missing words and says where the others are", () => {
    expect(
      placementStep("photo editor", [
        placement({ field: "subtitle", words: "editor" }),
        placement({ field: "keywordField", words: "editor" }),
      ]),
    ).toBe(
      'Add "editor" to the subtitle, or to the keyword field ("photo" is already in your listing)',
    );
  });

  it("names the form of a word the listing holds", () => {
    expect(
      placementStep("photo editors", [
        placement({
          field: "subtitle",
          words: "photo",
          forms: { editors: "editor" },
        }),
      ]),
    ).toBe(
      'Add "photo" to the subtitle. Your listing holds "editor", which counts for "editors"',
    );
  });

  it("reads a word named like an object key as listed", () => {
    expect(
      placementStep("app constructor", [
        placement({ field: "subtitle", words: "app" }),
      ]),
    ).toBe(
      'Add "app" to the subtitle ("constructor" is already in your listing)',
    );
  });

  it("says apart which words are listed and which forms are", () => {
    expect(
      placementStep("best photo editors", [
        placement({
          field: "subtitle",
          words: "best",
          forms: { editors: "editor" },
        }),
      ]),
    ).toBe(
      'Add "best" to the subtitle ("photo" is already in your listing). Your listing holds "editor", which counts for "editors"',
    );
  });

  it("reads the comma separated words of the keyword field", () => {
    expect(
      placementStep("best photo editor", [
        placement({ field: "keywordField", words: "best,editor" }),
      ]),
    ).toBe(
      'Add "best editor" to the keyword field ("photo" is already in your listing)',
    );
  });

  it("names several words already in the listing", () => {
    expect(
      placementStep("best photo editor maker", [
        placement({ field: "subtitle", words: "best" }),
      ]),
    ).toBe(
      'Add "best" to the subtitle ("photo", "editor", and "maker" are already in your listing)',
    );
  });

  it("never names a word the App Store matches anyway as already listed", () => {
    expect(
      placementStep("to do list", [
        placement({
          field: "keywordField",
          words: "do,list",
          needs: 8,
          free: 40,
        }),
      ]),
    ).toBe('Add "do list" to the keyword field');
    expect(
      placementStep("do not disturb", [
        placement({ field: "subtitle", words: "disturb" }),
      ]),
    ).toBe(
      'Add "disturb" to the subtitle ("do" and "not" are already in your listing)',
    );
    expect(
      placementStep("kid's planner", [
        placement({ field: "keywordField", words: "kid,planner" }),
      ]),
    ).toBe('Add "kid planner" to the keyword field');
    expect(
      placementStep("best photo editor app", [
        placement({ field: "subtitle", words: "best" }),
      ]),
    ).toBe(
      'Add "best" to the subtitle ("photo" and "editor" are already in your listing)',
    );
  });
});

describe("addsEveryWord", () => {
  it("knows whether the placement adds the whole keyword", () => {
    expect(
      addsEveryWord("photo editor", placement({ words: "photo editor" })),
    ).toBe(true);
    expect(addsEveryWord("photo editor", placement({ words: "editor" }))).toBe(
      false,
    );
    expect(
      addsEveryWord("photo editor", placement({ words: "editor,photo" })),
    ).toBe(true);
  });

  it("needs no word the App Store matches anyway", () => {
    expect(
      addsEveryWord(
        "the photo editor for a phone",
        placement({ words: "photo editor phone" }),
      ),
    ).toBe(true);
    expect(
      addsEveryWord("kid's planner", placement({ words: "kid planner" })),
    ).toBe(true);
  });
});

describe("roomNote", () => {
  it("says nothing while the field has room", () => {
    expect(roomNote(placement())).toBeNull();
  });

  it("says how many characters the words need and how many are free", () => {
    expect(roomNote(placement({ room: false, needs: 10, free: 2 }))).toBe(
      "It needs 10 characters and 2 are free: replace weaker words",
    );
  });

  it("counts one free character as one", () => {
    expect(roomNote(placement({ room: false, needs: 4, free: 1 }))).toBe(
      "It needs 4 characters and 1 is free: replace weaker words",
    );
  });

  it("says none are free instead of a negative count", () => {
    expect(roomNote(placement({ room: false, needs: 10, free: -20 }))).toBe(
      "It needs 10 characters and none are free: replace weaker words",
    );
  });

  it("names the words to keep in a field it has to rewrite", () => {
    expect(
      roomNote(
        placement({
          room: false,
          needs: 10,
          free: 2,
          keeps: ["credit", "savings"],
        }),
      ),
    ).toBe(
      'It needs 10 characters and 2 are free: keep "credit" and "savings", which your app name or better keywords you track use, and replace only as many of the other characters as you need',
    );
  });

  it("says when no better keyword uses the words there", () => {
    expect(
      roomNote(placement({ room: false, needs: 10, free: 2, keeps: [] })),
    ).toBe(
      "It needs 10 characters and 2 are free: no better keyword you track uses the words there, so replace only as many characters as you need",
    );
  });

  it("names every word to keep, however many there are", () => {
    expect(
      roomNote(
        placement({
          room: false,
          needs: 10,
          free: 2,
          keeps: ["a1", "b1", "c1", "d1", "e1", "f1", "g1", "h1"],
        }),
      ),
    ).toContain(
      'keep "a1", "b1", "c1", "d1", "e1", "f1", "g1", and "h1", which your app name',
    );
  });

  it("says none are free when the plan left no characters", () => {
    expect(roomNote(placement({ room: false, needs: 10, free: 0 }))).toBe(
      "It needs 10 characters and none are free: replace weaker words",
    );
  });
});

describe("blockedStep", () => {
  it("asks to wait for a move that is not live yet", () => {
    expect(blockedStep("habit tracker", ["move-unreleased"])).toBe(
      'Wait for the listing change that moves "habit tracker" out of the keyword field to go live; AsoBeast can advise it again if the change never goes out and the keyword still needs it',
    );
  });

  it("says a keyword of free words only has nothing to add", () => {
    expect(blockedStep("free apps", ["only-free-words"])).toBe(
      'No field takes "free apps" cleanly (words the App Store ignores); keep tracking it as it is or pause it',
    );
  });

  it("asks for no listing change when only leftover words are missing", () => {
    expect(blockedStep("chess com", ["leftover-words"])).toBe(
      'Leave your title and subtitle as they are for "chess com": the words missing there say nothing on their own',
    );
    expect(blockedStep("chess com", ["leftover-words", "too-long"])).toBe(
      'No field takes "chess com" cleanly (words that say nothing on their own and too long for the field); keep tracking it as it is or pause it',
    );
  });

  it("says the keyword field is not saved in AsoBeast", () => {
    expect(blockedStep("habit journal", ["keyword-field-unsaved"])).toBe(
      'Save this market\'s keyword field in AsoBeast first: no other field has room for "habit journal", and AsoBeast cannot see what the keyword field holds',
    );
  });

  it("asks to make the changes that take the space first", () => {
    expect(blockedStep("habit journal", ["field-taken"])).toBe(
      'Make the other keyword changes first: they take the space in your listing, so AsoBeast places "habit journal" once they are live',
    );
  });

  it("says the words of a full field are worth more", () => {
    expect(blockedStep("habit journal", ["nothing-to-replace"])).toBe(
      'No field takes "habit journal" cleanly (the words already there are worth more); keep tracking it as it is or pause it',
    );
  });

  it("says a field holds too many words to keep", () => {
    expect(blockedStep("habit journal", ["too-many-keeps"])).toBe(
      'No field takes "habit journal" cleanly (too many words there to keep); keep tracking it as it is or pause it',
    );
  });

  it("says the store shows more text than the field takes", () => {
    expect(blockedStep("photo editor", ["over-limit"])).toBe(
      'No field takes "photo editor" cleanly (the store shows more text there than you can save); keep tracking it as it is or pause it',
    );
  });

  it("names a store policy term", () => {
    expect(blockedStep("free vpn", ["policy-term"])).toBe(
      'No field takes "free vpn" cleanly (a store policy term); keep tracking it as it is or pause it',
    );
  });

  it("names every reason in plain words", () => {
    expect(
      blockedStep("photo editor", [
        "contains-generic-word",
        "repeats-title-word",
      ]),
    ).toBe(
      'No field takes "photo editor" cleanly (a word the App Store ignores and words already in your title); keep tracking it as it is or pause it',
    );
  });

  it("words every placement block without naming a rule", () => {
    const step = blockedStep("budget", [
      "repeats-subtitle-word",
      "contains-own-brand",
      "contains-competitor-brand",
      "too-long",
      "not-covered",
      "keyword-stuffing",
      "emoji",
    ]);

    expect(step).toBe(
      'No field takes "budget" cleanly (words already in your subtitle, your own brand, a competitor\'s brand, too long for the field, the store would not match the phrase there, a repeated word, and a listing check); keep tracking it as it is or pause it',
    );
  });

  it("names one listing check once for several unknown rules", () => {
    expect(blockedStep("budget", ["emoji", "special-characters"])).toBe(
      'No field takes "budget" cleanly (a listing check); keep tracking it as it is or pause it',
    );
  });

  it("leaves the reasons out when there are none", () => {
    expect(blockedStep("budget", [])).toBe(
      'No field takes "budget" cleanly; keep tracking it as it is or pause it',
    );
  });
});

describe("heldStep", () => {
  it("waits for volatile rankings to settle", () => {
    expect(heldStep("free vpn", "serp.hold_volatile")).toBe(
      'Wait until the rankings for "free vpn" settle before changing your listing',
    );
  });

  it("waits for an unexplained drop to be explained", () => {
    expect(heldStep("free vpn", "rank.investigate_unexplained_drop")).toBe(
      'Wait until the drop in "free vpn" is explained before changing your listing',
    );
  });
});

describe("removalStep", () => {
  it("names the words to take out of the keyword field", () => {
    expect(
      removalStep({ field: "keywordField", words: "habit,tracker" }, [
        "subtitle",
      ]),
    ).toBe(
      'Then take "habit" and "tracker" out of the keyword field, so it does not repeat the subtitle',
    );
  });

  it("names one word alone", () => {
    expect(
      removalStep({ field: "keywordField", words: "budget" }, ["title"]),
    ).toBe(
      'Then take "budget" out of the keyword field, so it does not repeat the title',
    );
  });
});
