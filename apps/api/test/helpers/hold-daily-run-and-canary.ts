export function holdDailyRunAndCanary(): void {
  process.env.CRON_DAILY = '0 0 29 2 *';
  process.env.CRON_STORE_CANARY = '';
}
