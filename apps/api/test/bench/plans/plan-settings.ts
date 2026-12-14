export const PLAN_SETTINGS: Record<string, string> = {
  session_preload_libraries: 'auto_explain',
  'auto_explain.log_min_duration': process.env.BENCH_PLAN_MS ?? '100',
  'auto_explain.log_analyze': 'on',
  'auto_explain.log_buffers': 'on',
  'auto_explain.log_format': 'json',
};

export function withPlanSettings(
  databaseUrl: string,
  settings: Record<string, string>,
): string {
  const url = new URL(databaseUrl);
  url.searchParams.set(
    'options',
    Object.entries(settings)
      .map(([name, value]) => `-c ${name}=${value}`)
      .join(' '),
  );
  return url.toString();
}
