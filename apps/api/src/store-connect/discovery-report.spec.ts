import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  DiscoveryHeaderError,
  DiscoveryLineError,
  MAX_LINE_CHARS,
  hasPageTitleColumn,
  pageTypeOf,
  pivotDetailedReport,
  pivotDiscoveryReport,
  sourceTypeOf,
} from './discovery-report';

const FIXTURE = readFileSync(
  join(__dirname, 'fixtures', 'asc', 'discovery-standard.tsv'),
  'utf8',
);

const LARGE_REPORT_TIMEOUT_MS = 30_000;

const pivot = (text: string) =>
  pivotDiscoveryReport(gzipSync(Buffer.from(text)), '2026-09-12');

describe('pivotDiscoveryReport', () => {
  it('sums device and platform rows into one funnel key', async () => {
    const rows = await pivot(FIXTURE);
    const usSearch = rows.find(
      (row) =>
        row.date === '2026-09-10' &&
        row.territory === 'United States' &&
        row.sourceType === 'search' &&
        row.pageType === 'noPage',
    );

    expect(usSearch).toMatchObject({
      impressions: 1500,
      uniqueImpressions: 1150,
      pageViews: 0,
      gets: 0,
    });
  });

  it('maps events to counters and ignores an open tap', async () => {
    const rows = await pivot(FIXTURE);
    const usProduct = rows.find(
      (row) =>
        row.date === '2026-09-10' &&
        row.territory === 'United States' &&
        row.pageType === 'productPage',
    );

    expect(usProduct).toEqual({
      date: '2026-09-10',
      territory: 'United States',
      sourceType: 'search',
      pageType: 'productPage',
      impressions: 0,
      uniqueImpressions: 0,
      pageViews: 240,
      uniquePageViews: 200,
      gets: 60,
      uniqueGets: 55,
      processingDate: '2026-09-12',
    });
  });

  it('keeps one row per date, territory, source and page type', async () => {
    const rows = await pivot(FIXTURE);

    expect(rows).toHaveLength(7);
    expect(rows.every((row) => row.processingDate === '2026-09-12')).toBe(true);
  });

  it('reads the header by name and ignores unknown columns', async () => {
    const withCampaign = FIXTURE.split('\n')
      .map((line, index) =>
        line.length === 0
          ? line
          : `${index === 0 ? 'Campaign' : 'spring'}\t${line}`,
      )
      .join('\n');

    await expect(pivot(withCampaign)).resolves.toEqual(await pivot(FIXTURE));
  });

  it('reads windows line endings and a byte order mark', async () => {
    await expect(
      pivot(`\uFEFF${FIXTURE.replace(/\n/g, '\r\n')}`),
    ).resolves.toEqual(await pivot(FIXTURE));
  });

  it('refuses a header missing a required column', async () => {
    const missing = FIXTURE.replace('Unique Counts', 'Uniques');

    await expect(pivot(missing)).rejects.toThrow(DiscoveryHeaderError);
    await expect(pivot(missing)).rejects.toThrow('Unique Counts');
  });

  it('parses a gzip stream of two members', async () => {
    const [header, ...lines] = FIXTURE.trim().split('\n');
    const first = gzipSync(
      Buffer.from(`${header}\n${lines.slice(0, 6).join('\n')}\n`),
    );
    const second = gzipSync(Buffer.from(`${lines.slice(6).join('\n')}\n`));

    await expect(
      pivotDiscoveryReport(Buffer.concat([first, second]), '2026-09-12'),
    ).resolves.toEqual(await pivot(FIXTURE));
  });

  it('accepts a month first date', async () => {
    const rows = await pivot(FIXTURE.replace(/2026-09-10/g, '09/10/2026'));

    expect(rows.some((row) => row.date === '2026-09-10')).toBe(true);
  });

  it('skips a row whose date or counts cannot be read', async () => {
    const broken = `${FIXTURE}not a date\tFocus Timer\t1\tImpression\tNo page\tApp Store search\t\tiPhone\tiOS\tUnited States\t5\t5\n2026-09-11\tFocus Timer\t1\tImpression\tNo page\tApp Store search\t\tiPhone\tiOS\tUnited States\tmany\t5\n`;

    await expect(pivot(broken)).resolves.toEqual(await pivot(FIXTURE));
  });

  it(
    'parses in bounded memory through the stream',
    async () => {
      const [header] = FIXTURE.split('\n');
      const line =
        '2026-09-10\tFocus Timer\t1\tImpression\tNo page\tApp Store search\t\tiPhone\tiOS 18.0\tUnited States\t1\t1\n';
      const big = gzipSync(Buffer.from(`${header}\n${line.repeat(200_000)}`));

      const rows = await pivotDiscoveryReport(big, '2026-09-12');

      expect(rows).toHaveLength(1);
      expect(rows[0].impressions).toBe(200_000);
    },
    LARGE_REPORT_TIMEOUT_MS,
  );

  it('refuses a line longer than the bound instead of buffering it', async () => {
    const [header] = FIXTURE.split('\n');

    await expect(
      pivot(`${header}\n${'x'.repeat(MAX_LINE_CHARS + 10)}`),
    ).rejects.toBeInstanceOf(DiscoveryLineError);
  });

  it('answers no rows for an empty file', async () => {
    await expect(
      pivotDiscoveryReport(Buffer.alloc(0), '2026-09-12'),
    ).resolves.toEqual([]);
  });
});

describe('funnel dimensions', () => {
  it.each([
    ['App Store search', 'search'],
    ['App Store browse', 'browse'],
    ['App referrer', 'referrer'],
    ['Web referrer', 'referrer'],
    ['App Clip', 'other'],
    ['Unavailable', 'other'],
  ])('maps the source type %s', (raw, mapped) => {
    expect(sourceTypeOf(raw)).toBe(mapped);
  });

  it.each([
    ['Product page', 'productPage'],
    ['No page', 'noPage'],
    ['In-app event', 'inAppEvent'],
    ['Store sheet', 'storeSheet'],
    ['Media view', 'other'],
  ])('maps the page type %s', (raw, mapped) => {
    expect(pageTypeOf(raw)).toBe(mapped);
  });
});

describe('pivotDetailedReport', () => {
  const DETAILED = readFileSync(
    join(__dirname, 'fixtures', 'asc', 'discovery-detailed.tsv'),
    'utf8',
  );
  const [DETAILED_HEADER] = DETAILED.split('\n');

  it('pivots the detailed report by page title and source type and drops rows of no page or no title', async () => {
    const rows = await pivotDetailedReport(
      gzipSync(Buffer.from(DETAILED)),
      '2026-09-12',
    );

    expect(rows).toEqual([
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Default product page',
        sourceType: 'search',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 300,
        uniquePageViews: 250,
        gets: 40,
        uniqueGets: 38,
        processingDate: '2026-09-12',
      },
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Default product page',
        sourceType: 'referrer',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 12,
        uniquePageViews: 11,
        gets: 0,
        uniqueGets: 0,
        processingDate: '2026-09-12',
      },
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Summer sale',
        sourceType: 'search',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 100,
        uniquePageViews: 90,
        gets: 7,
        uniqueGets: 7,
        processingDate: '2026-09-12',
      },
    ]);
  });

  it('maps every source type, splits one page key by source and ignores uncounted events or engagements', async () => {
    const lines = [
      DETAILED_HEADER,
      '2026-09-10\tFocus Timer\t1\tPage view\tProduct page\tDefault product page\tApp Store search\t\t\t\tiPhone\tiOS 18.0\tUS\t10\t8',
      '2026-09-10\tFocus Timer\t1\tPage view\tProduct page\tDefault product page\tApp Store browse\t\t\t\tiPhone\tiOS 18.0\tUS\t20\t15',
      '2026-09-10\tFocus Timer\t1\tPage view\tProduct page\tDefault product page\tApp Referrer\t\t\t\tiPhone\tiOS 18.0\tUS\t30\t25',
      '2026-09-10\tFocus Timer\t1\tPage view\tProduct page\tDefault product page\tApp Clip\t\t\t\tiPhone\tiOS 18.0\tUS\t40\t35',
      '2026-09-10\tFocus Timer\t1\tPage view\tProduct page\tSummer sale\tApp Store search\t\t\t\tiPhone\tiOS 18.0\tUS\t5\t4',
      '2026-09-10\tFocus Timer\t1\tPage view\tProduct page\tSummer sale\tApp Store browse\t\t\t\tiPhone\tiOS 18.0\tUS\t6\t5',
      '2026-09-10\tFocus Timer\t1\tTap\tProduct page\tSummer sale\tApp Store search\t\t\tOpen\tiPhone\tiOS 18.0\tUS\t3\t3',
      '2026-09-10\tFocus Timer\t1\tInstall\tProduct page\tSummer sale\tApp Store search\t\t\t\tiPhone\tiOS 18.0\tUS\t2\t2',
    ].join('\n');

    const rows = await pivotDetailedReport(
      gzipSync(Buffer.from(lines)),
      '2026-09-12',
    );

    expect(rows).toEqual([
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Default product page',
        sourceType: 'search',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 10,
        uniquePageViews: 8,
        gets: 0,
        uniqueGets: 0,
        processingDate: '2026-09-12',
      },
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Default product page',
        sourceType: 'browse',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 20,
        uniquePageViews: 15,
        gets: 0,
        uniqueGets: 0,
        processingDate: '2026-09-12',
      },
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Default product page',
        sourceType: 'referrer',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 30,
        uniquePageViews: 25,
        gets: 0,
        uniqueGets: 0,
        processingDate: '2026-09-12',
      },
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Default product page',
        sourceType: 'other',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 40,
        uniquePageViews: 35,
        gets: 0,
        uniqueGets: 0,
        processingDate: '2026-09-12',
      },
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Summer sale',
        sourceType: 'search',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 5,
        uniquePageViews: 4,
        gets: 0,
        uniqueGets: 0,
        processingDate: '2026-09-12',
      },
      {
        date: '2026-09-10',
        territory: 'US',
        pageTitle: 'Summer sale',
        sourceType: 'browse',
        impressions: 0,
        uniqueImpressions: 0,
        pageViews: 6,
        uniquePageViews: 5,
        gets: 0,
        uniqueGets: 0,
        processingDate: '2026-09-12',
      },
    ]);
  });

  it('requires the page title column', async () => {
    await expect(
      pivotDetailedReport(
        gzipSync(Buffer.from(DETAILED.replace('Page Title', 'Title'))),
        '2026-09-12',
      ),
    ).rejects.toThrow('Page Title');
  });
});

describe('hasPageTitleColumn', () => {
  const STANDARD = readFileSync(
    join(__dirname, 'fixtures', 'asc', 'discovery-standard.tsv'),
    'utf8',
  );
  const DETAILED = readFileSync(
    join(__dirname, 'fixtures', 'asc', 'discovery-detailed.tsv'),
    'utf8',
  );

  it('returns true for the detailed fixture and false for the standard fixture or an empty buffer', async () => {
    await expect(
      hasPageTitleColumn(gzipSync(Buffer.from(DETAILED))),
    ).resolves.toBe(true);
    await expect(
      hasPageTitleColumn(gzipSync(Buffer.from(STANDARD))),
    ).resolves.toBe(false);
    await expect(hasPageTitleColumn(Buffer.alloc(0))).resolves.toBe(false);
    await expect(hasPageTitleColumn(gzipSync(Buffer.alloc(0)))).resolves.toBe(
      false,
    );
  });

  it('strips a byte order mark, trims header names and inspects only the first line', async () => {
    await expect(
      hasPageTitleColumn(
        gzipSync(Buffer.from('\uFEFFDate\t Page Title \r\nbody\n')),
      ),
    ).resolves.toBe(true);
    await expect(
      hasPageTitleColumn(gzipSync(Buffer.from('Date\tEvent\nPage Title\n'))),
    ).resolves.toBe(false);
  });

  it('skips leading blank lines before checking the header', async () => {
    await expect(
      hasPageTitleColumn(gzipSync(Buffer.from(`\n  \r\n${DETAILED}`))),
    ).resolves.toBe(true);
  });
});
