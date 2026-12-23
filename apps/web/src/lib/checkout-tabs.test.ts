import { afterEach, describe, expect, it, vi } from "vitest";
import { announceCheckout, checkoutOpenElsewhere } from "./checkout-tabs";

const stops: (() => void)[] = [];

const openTab = (clientSecret: string, askedAt = 1) => {
  const onReplaced = vi.fn();
  stops.push(announceCheckout({ clientSecret, askedAt }, onReplaced));
  return onReplaced;
};

const delivered = () => new Promise((resolve) => setTimeout(resolve, 20));

afterEach(() => {
  for (const stop of stops.splice(0)) stop();
  vi.unstubAllGlobals();
});

describe("announceCheckout", () => {
  it("tells the other tab that another form replaced its own", async () => {
    const first = openTab("cs_1");
    const second = openTab("cs_2");
    await delivered();

    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });

  it("closes the tab whose older answer arrived last", async () => {
    const current = openTab("cs_2", 2);
    const late = openTab("cs_1", 1);
    await delivered();

    expect(current).not.toHaveBeenCalled();
    expect(late).toHaveBeenCalledOnce();
  });

  it("leaves two tabs that share one form alone", async () => {
    const first = openTab("cs_1");
    const second = openTab("cs_1");
    await delivered();

    expect(first).not.toHaveBeenCalled();
    expect(second).not.toHaveBeenCalled();
  });

  it("does nothing in a browser without the channel", () => {
    vi.stubGlobal("BroadcastChannel", undefined);

    expect(() => openTab("cs_1")).not.toThrow();
  });
});

describe("checkoutOpenElsewhere", () => {
  it("hears a tab that holds a form", async () => {
    openTab("cs_1");

    await expect(checkoutOpenElsewhere()).resolves.toBe(true);
  });

  it("hears nothing from a tab whose form was closed", async () => {
    openTab("cs_1");
    stops.pop()?.();

    await expect(checkoutOpenElsewhere()).resolves.toBe(false);
  });

  it("answers no in a browser without the channel", async () => {
    vi.stubGlobal("BroadcastChannel", undefined);

    await expect(checkoutOpenElsewhere()).resolves.toBe(false);
  });
});
