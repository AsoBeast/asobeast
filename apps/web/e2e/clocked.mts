import { test as base, type BrowserContext } from "@playwright/test";
import { runClockOffset, shiftClock } from "./run-clock.mts";

export async function keepRunClock(context: BrowserContext): Promise<void> {
  const offset = runClockOffset();
  if (offset !== 0) await context.addInitScript(shiftClock, offset);
}

export const test = base.extend({
  context: async ({ context }, provide) => {
    await keepRunClock(context);
    await provide(context);
  },
});

export { expect } from "@playwright/test";
