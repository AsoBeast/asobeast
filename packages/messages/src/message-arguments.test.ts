import { describe, expect, it } from "vitest";
import { messageFacts } from "./check";
import * as english from "./en";

const argumentsOf = (messages: Readonly<Record<string, string>>) =>
  Object.fromEntries(
    Object.entries(messages).map(([key, message]) => [
      key,
      messageFacts(message).arguments,
    ]),
  );

describe("the typed message arguments", () => {
  it("name what every English message takes", async () => {
    const named = Object.fromEntries(
      Object.entries(english).map(([namespace, messages]) => [
        namespace,
        argumentsOf(messages),
      ]),
    );

    await expect(
      `export const MESSAGE_ARGUMENTS = ${JSON.stringify(named, null, 2)} as const;\n`,
    ).toMatchFileSnapshot("./message-arguments.ts");
  });
});
