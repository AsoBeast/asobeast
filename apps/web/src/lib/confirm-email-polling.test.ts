import { describe, expect, it } from "vitest";
import type { AuthUser } from "@asobeast/shared";
import {
  CONFIRM_POLL_ANSWERS,
  CONFIRM_POLL_MS,
  confirmEmailPollInterval,
} from "./confirm-email-polling";

const waiting: Pick<AuthUser, "entryStep"> = { entryStep: "confirm-email" };
const confirmed: Pick<AuthUser, "entryStep"> = { entryStep: "choose-plan" };
const stepless: Pick<AuthUser, "entryStep"> = {};

const state = (
  data: Pick<AuthUser, "entryStep"> | undefined,
  dataUpdateCount = 0,
  errorUpdateCount = 0,
) => ({ data, dataUpdateCount, errorUpdateCount });

describe("confirmEmailPollInterval", () => {
  it.each([
    ["before any answer", state(undefined)],
    ["after a failed read with no answer", state(undefined, 0, 1)],
    ["while the address waits", state(waiting, 1)],
    ["one short of the bound", state(waiting, CONFIRM_POLL_ANSWERS - 2, 1)],
  ])("asks again %s", (_case, query) => {
    expect(confirmEmailPollInterval(query)).toBe(CONFIRM_POLL_MS);
  });

  it.each([
    ["answers", state(waiting, CONFIRM_POLL_ANSWERS)],
    ["errors", state(undefined, 0, CONFIRM_POLL_ANSWERS)],
    ["answers and errors together", state(waiting, 200, 160)],
  ])("stops after enough %s", (_case, query) => {
    expect(confirmEmailPollInterval(query)).toBe(false);
  });

  it("stops with the first answer that no longer waits", () => {
    expect(confirmEmailPollInterval(state(confirmed, 1))).toBe(false);
    expect(confirmEmailPollInterval(state(stepless, 1))).toBe(false);
  });
});
