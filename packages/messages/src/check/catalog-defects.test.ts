import { describe, expect, it } from "vitest";
import {
  catalogDefects,
  flatMessages,
  messageDefects,
} from "./catalog-defects";
import { messageFacts } from "./message-facts";

describe("messageFacts", () => {
  it("names every argument and the kind of value it takes", () => {
    expect(
      messageFacts(
        "{app} has {count, plural, one {{count} tip} other {{count} tips}} for {store, select, play {Play} other {{market}}}",
      ).arguments,
    ).toEqual({ app: "text", count: "number", store: "text", market: "text" });
  });

  it("names an argument that shares its name with a property of every object", () => {
    expect(
      Object.entries(
        messageFacts("{constructor} and {toString, plural, other {x}}")
          .arguments,
      ),
    ).toEqual([
      ["constructor", "text"],
      ["toString", "number"],
    ]);
  });

  it("finds the arguments inside a tag", () => {
    expect(
      messageFacts("Read <guide>the {name} guide</guide>").arguments,
    ).toEqual({ name: "text" });
  });

  it.each([
    "{count, plural, one {# app} other {# apps}}",
    "{spent, number, ::percent} spent",
    "Since {day, date, medium}",
    "At {hour, time, short}",
  ])("sees that %j formats with the engine", (message) => {
    expect(messageFacts(message).formatsWithTheEngine).toBe(true);
  });

  it("lets a number sign outside a plural stand for itself", () => {
    expect(messageFacts("at #{position}")).toMatchObject({
      arguments: { position: "text" },
      formatsWithTheEngine: false,
    });
  });
});

describe("messageDefects", () => {
  const english = "{count, plural, one {{count} app} other {{count} apps}}";

  it("passes a translation with the same arguments and every plural form", () => {
    expect(
      messageDefects(
        english,
        "{count, plural, one {{count} a} few {{count} b} many {{count} c} other {{count} d}}",
        "ru",
      ),
    ).toEqual([]);
  });

  it("names the plural forms a locale needs and the translation lacks", () => {
    expect(messageDefects(english, english, "ru")).toEqual([
      "{count} lacks the plural forms few, many",
    ]);
  });

  it("lets an exact value sit beside the forms", () => {
    expect(
      messageDefects(
        english,
        "{count, plural, =0 {none} one {{count} app} other {{count} apps}}",
        "en",
      ),
    ).toEqual([]);
  });

  it("refuses a translation that renames or drops an argument", () => {
    expect(messageDefects("{app} at {rank}", "{name} at {rank}", "en")).toEqual(
      ["takes (name, rank) where English takes (app, rank)"],
    );
    expect(messageDefects("{app} at {rank}", "at {rank}", "en")).toEqual([
      "takes (rank) where English takes (app, rank)",
    ]);
  });

  it("lets a language without plural forms print the count alone", () => {
    expect(messageDefects(english, "{count} 个应用", "zh-CN")).toEqual([]);
  });

  it("refuses a plural on a value English does not pass as a number", () => {
    expect(
      messageDefects(
        "{hours} hours",
        "{hours, plural, one {{hours} hour} other {{hours} hours}}",
        "en",
      ),
    ).toEqual(["counts {hours}, which English does not pass as a number"]);
  });

  it("refuses a translation that drops an argument named like a built in", () => {
    expect(messageDefects("{constructor} is ready", "Ready", "en")).toEqual([
      "takes () where English takes (constructor)",
    ]);
  });

  it("refuses a translation that is not an ICU message", () => {
    expect(messageDefects("{app}", "{app", "en")).toEqual([
      expect.stringMatching(/^is not an ICU message: /),
    ]);
  });

  it("refuses a number the engine would format", () => {
    expect(
      messageDefects(
        english,
        "{count, plural, one {# app} other {# apps}}",
        "en",
      ),
    ).toEqual([
      "formats a number or a date with the engine; pass the worded value",
    ]);
  });
});

describe("catalogDefects", () => {
  const english = { menu: { signOut: "Sign out", hello: "Hello {name}" } };

  it("finds nothing in English checked against itself", () => {
    expect(catalogDefects(english, english, "en")).toEqual({
      defects: [],
      untranslated: [],
    });
  });

  it("refuses a key English does not have and only reports a missing one", () => {
    expect(
      catalogDefects(
        english,
        { menu: { hello: "Hallo {name}", gone: "Weg" } },
        "de",
      ),
    ).toEqual({
      defects: ["menu.gone is not a key of English"],
      untranslated: ["menu.signOut"],
    });
  });

  it("names the key of a broken message", () => {
    expect(
      catalogDefects(english, { menu: { hello: "Hallo {naam}" } }, "nl")
        .defects,
    ).toEqual(["menu.hello takes (naam) where English takes (name)"]);
  });
});

describe("flatMessages", () => {
  it("joins the keys of a nested catalog with dots", () => {
    expect([...flatMessages({ a: { b: "x" }, c: "y" })]).toEqual([
      ["a.b", "x"],
      ["c", "y"],
    ]);
  });
});
