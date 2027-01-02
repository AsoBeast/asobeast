import type { Locator } from "@playwright/test";

export const LANDSCAPE_PIXELS =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAABCAIAAAB7QOjdAAAAC0lEQVR4nGNoAAMACocDAcTGH2YAAAAASUVORK5CYII=";

export const renditionWidth = (image: Locator): Promise<number> =>
  image.evaluate((node: HTMLImageElement) =>
    Number(URL.parse(node.currentSrc)?.searchParams.get("w") ?? NaN),
  );
