const OFFSET_VARIABLE = "E2E_CLOCK_OFFSET_MS";
const START_VARIABLE = "E2E_CLOCK_START";
const NOON_UTC = 12;

export function startRunAtNoon(): void {
  process.env[START_VARIABLE] ??= process.env[OFFSET_VARIABLE]
    ? "chosen"
    : "noon";
  const noon = new Date();
  noon.setUTCHours(NOON_UTC, 0, 0, 0);
  process.env[OFFSET_VARIABLE] ??= String(noon.getTime() - Date.now());
}

export const startsAtChosenHour = (): boolean =>
  process.env[START_VARIABLE] === "chosen";

export const runClockOffset = (): number =>
  Number(process.env[OFFSET_VARIABLE] ?? 0);

export function shiftClock(offset: number): void {
  const clock = globalThis as { onRunClock?: true };
  if (clock.onRunClock) return;
  clock.onRunClock = true;
  const RealDate = Date;
  const realNow = RealDate.now.bind(RealDate);
  RealDate.now = () => realNow() + offset;
  globalThis.Date = new Proxy(RealDate, {
    apply: (target) => new target(target.now()).toString(),
    construct: (target, values, called) =>
      Reflect.construct(
        target,
        values.length === 0 ? [target.now()] : values,
        called,
      ) as Date,
  });
}

export function shiftNodeClock(): void {
  const offset = runClockOffset();
  if (offset !== 0) shiftClock(offset);
}
