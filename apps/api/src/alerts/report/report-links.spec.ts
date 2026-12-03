import { productivityChart } from '../chart-events.fixture';
import { reportLinks } from './report-links';

const ORIGIN = 'https://aso.example.com';

describe('reportLinks', () => {
  it('builds no link without an origin', () => {
    const links = reportLinks(null);

    expect(links.home).toBeNull();
    expect(links.app('a')).toBeNull();
    expect(links.group('a', 'rankDrops', 3)).toBeNull();
    expect(links.competitors('a', 14)).toBeNull();
    expect(links.charts(productivityChart, 3)).toBeNull();
    expect(links.chart(productivityChart, '2026-07-22')).toBeNull();
  });

  it('opens the home page and the app page', () => {
    const links = reportLinks(ORIGIN);

    expect(links.home).toEqual({ href: `${ORIGIN}/`, label: 'Open AsoBeast' });
    expect(links.app('a')).toEqual({
      href: `${ORIGIN}/apps/a`,
      label: 'Open app',
    });
  });

  it.each([
    ['rankDrops', '/apps/a/keywords'],
    ['overtakes', '/apps/a/keywords'],
    ['serpEntrants', '/apps/a/rankings'],
    ['changes', '/apps/a/changes'],
    ['ratingDrops', '/apps/a/reviews'],
    ['reviewSpikes', '/apps/a/reviews'],
    ['actions', '/apps/a/actions'],
  ] as const)('sends the %s group to %s', (kind, path) => {
    expect(reportLinks(ORIGIN).group('a', kind, 32)).toEqual({
      href: `${ORIGIN}${path}`,
      label: 'See all 32 in AsoBeast',
    });
  });

  it('lists the funnel spikes of the app on the alerts page', () => {
    expect(reportLinks(ORIGIN).funnelSpikes('a', 3)).toEqual({
      href: `${ORIGIN}/alerts?app=a&type=funnel.browse_spike,funnel.install_spike,funnel.new_market`,
      label: 'See all 3 in AsoBeast',
    });
    expect(reportLinks(null).funnelSpikes('a', 3)).toBeNull();
  });

  it('filters the reviews page to the one score the group holds', () => {
    expect(
      reportLinks(ORIGIN).group('a', 'negativeReviews', 4, [1, 1])?.href,
    ).toBe(`${ORIGIN}/apps/a/reviews?score=1`);
  });

  it('lists the lowest reviews first when the group holds several scores', () => {
    expect(
      reportLinks(ORIGIN).group('a', 'negativeReviews', 4, [2, 1, 2])?.href,
    ).toBe(`${ORIGIN}/apps/a/reviews?sort=lowest`);
    expect(reportLinks(ORIGIN).group('a', 'negativeReviews', 4)?.href).toBe(
      `${ORIGIN}/apps/a/reviews?sort=lowest`,
    );
  });

  it('opens the reviews page at one score', () => {
    expect(reportLinks(ORIGIN).reviews('a', 3)).toEqual({
      href: `${ORIGIN}/apps/a/reviews?score=3`,
      label: 'Open reviews',
    });
    expect(reportLinks(null).reviews('a', 3)).toBeNull();
  });

  it('filters new reviews to their one score and opens the page otherwise', () => {
    expect(
      reportLinks(ORIGIN).group('a', 'newReviews', 3, [5, 5, 5])?.href,
    ).toBe(`${ORIGIN}/apps/a/reviews?score=5`);
    expect(reportLinks(ORIGIN).group('a', 'newReviews', 2, [5, 1])?.href).toBe(
      `${ORIGIN}/apps/a/reviews`,
    );
  });

  it('names the total of the competitors it links to', () => {
    expect(reportLinks(ORIGIN).competitors('a', 14)).toEqual({
      href: `${ORIGIN}/apps/a/competitors`,
      label: 'See all 14 competitors',
    });
  });

  it('opens an action only when the payload links to it', () => {
    const links = reportLinks(null);

    expect(links.action('https://aso.example.com/actions?action=x')).toEqual({
      href: 'https://aso.example.com/actions?action=x',
      label: 'Open the action',
    });
    expect(links.action(null)).toBeNull();
  });

  it('links the chart moves group to the columns of their category', () => {
    const links = reportLinks(ORIGIN);

    expect(links.charts(productivityChart, 3)).toEqual({
      href: `${ORIGIN}/charts?store=APP_STORE&country=us&genre=6007&device=iphone`,
      label: 'See all 3 in AsoBeast',
    });
    expect(links.charts(null, 3)).toBeNull();
  });

  it('opens the table of one chart on the day of the move', () => {
    expect(reportLinks(ORIGIN).chart(productivityChart, '2026-07-22')).toEqual({
      href: `${ORIGIN}/charts?store=APP_STORE&country=us&genre=6007&device=iphone&view=table&collection=free&date=2026-07-22`,
      label: 'Open the chart',
    });
  });
});

describe('the rating and review links', () => {
  it('opens the action of a rating drop, else the reviews page', () => {
    const links = reportLinks(ORIGIN);

    expect(links.ratingDrop('a', 'act_1')).toEqual({
      href: `${ORIGIN}/actions?action=act_1`,
      label: 'Open the action',
    });
    expect(links.ratingDrop('a', null)).toEqual({
      href: `${ORIGIN}/apps/a/reviews`,
      label: 'Open reviews',
    });
    expect(links.appReviews('a')).toEqual({
      href: `${ORIGIN}/apps/a/reviews`,
      label: 'Open reviews',
    });
  });

  it('builds neither without an origin', () => {
    const links = reportLinks(null);

    expect(links.ratingDrop('a', 'act_1')).toBeNull();
    expect(links.appReviews('a')).toBeNull();
  });
});
