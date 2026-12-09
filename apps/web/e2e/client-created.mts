import type { Locator, Page } from "@playwright/test";

const LOOKUP = "__madeByClient";

export async function trackClientElements(page: Page): Promise<void> {
  await page.addInitScript((lookup) => {
    const made = new WeakSet<Element>();
    const create = Document.prototype.createElement;
    Document.prototype.createElement = function (
      this: Document,
      ...args: Parameters<Document["createElement"]>
    ) {
      const element = create.apply(this, args);
      made.add(element);
      return element;
    } as Document["createElement"];
    Object.assign(window, {
      [lookup]: (element: Element) => made.has(element),
    });
  }, LOOKUP);
}

export async function madeByServer(locator: Locator): Promise<boolean> {
  return locator.evaluate((element, lookup) => {
    const madeByClient: unknown = Reflect.get(window, lookup);
    if (typeof madeByClient !== "function") {
      throw new Error("Call trackClientElements before the page loads");
    }
    return !madeByClient(element);
  }, LOOKUP);
}
