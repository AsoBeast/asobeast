import { describe, expect, it } from "vitest";
import { ENGLISH } from "./catalog";
import { messageFacts } from "./check";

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
      Object.entries(ENGLISH).map(([namespace, messages]) => [
        namespace,
        argumentsOf(messages),
      ]),
    );

    await expect(
      `export const MESSAGE_ARGUMENTS = ${JSON.stringify(named, null, 2)} as const;\n`,
    ).toMatchFileSnapshot("./message-arguments.ts");
  });
});
