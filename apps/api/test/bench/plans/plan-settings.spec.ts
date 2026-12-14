import { PLAN_SETTINGS, withPlanSettings } from './plan-settings';

describe('withPlanSettings', () => {
  it('passes each setting as a startup option', () => {
    const url = new URL(
      withPlanSettings('postgresql://u:p@h:5434/x_bench', {
        a: '1',
        'b.c': 'on',
      }),
    );
    expect(url.searchParams.get('options')).toBe('-c a=1 -c b.c=on');
    expect(url.pathname).toBe('/x_bench');
  });

  it('keeps a query parameter the URL already had', () => {
    const url = new URL(
      withPlanSettings('postgresql://u:p@h:5434/x_bench?sslmode=disable', {
        a: '1',
      }),
    );
    expect(url.searchParams.get('sslmode')).toBe('disable');
    expect(url.searchParams.get('options')).toBe('-c a=1');
  });

  it('loads auto_explain with analyzed JSON plans', () => {
    expect(PLAN_SETTINGS).toMatchObject({
      session_preload_libraries: 'auto_explain',
      'auto_explain.log_analyze': 'on',
      'auto_explain.log_buffers': 'on',
      'auto_explain.log_format': 'json',
    });
  });
});
