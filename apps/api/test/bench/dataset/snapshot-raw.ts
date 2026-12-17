import { Store } from '@prisma/client';

const SCREENSHOT_COUNT = 10;
const RELEASE_NOTES =
  'Bug fixes and performance improvements. We rebuilt the search screen, added offline mode and a dark theme, and made sync faster on slow networks.';

export function snapshotRaw(store: Store): Record<string, unknown> {
  const screenshots = Array.from(
    { length: SCREENSHOT_COUNT },
    (_, i) =>
      `https://bench.invalid/screenshots/${store.toLowerCase()}/${i + 1}.png`,
  );
  const common = {
    developer: 'Bench Studio',
    developerId: 'bench-developer',
    developerWebsite: 'https://bench.invalid',
    icon: 'https://bench.invalid/icon.png',
    screenshots,
    price: 0,
    free: true,
    currency: 'USD',
    contentRating: '4+',
    histogram: { 1: 120, 2: 80, 3: 210, 4: 940, 5: 4650 },
  };
  return store === Store.APP_STORE
    ? {
        ...common,
        releaseNotes: RELEASE_NOTES,
        primaryGenre: 'Business',
        genreIds: ['6000', '36'],
        primaryGenreId: 6000,
        languages: ['EN', 'ES', 'DE', 'FR'],
        supportedDevices: ['iPhone15', 'iPadPro'],
        size: '84123648',
        requiredOsVersion: '16.0',
      }
    : {
        ...common,
        recentChanges: RELEASE_NOTES,
        genre: 'Productivity',
        genreId: 'PRODUCTIVITY',
        installs: '100,000+',
        minInstalls: 100000,
        androidVersion: '8.0',
        adSupported: false,
        offersIAP: true,
      };
}
