import { config } from 'dotenv';
import { join } from 'path';
import { TEST_AUTH_SECRET } from './helpers/auth-env';
import { holdDailyRunAndCanary } from './helpers/hold-daily-run-and-canary';
import { assertTestDatabase } from './helpers/test-database';

config({ path: join(__dirname, '.env.test'), override: true });
assertTestDatabase(process.env.DATABASE_URL);
process.env.AUTH_SECRET = TEST_AUTH_SECRET;
process.env.BILLING_ENABLED = 'false';
holdDailyRunAndCanary();
process.env.AI_CALLS_PER_MONTH = '';
process.env.SCREENSHOT_OCR = 'false';
process.env.STORE_CONNECT_ENCRYPTION_KEY = '';
process.env.STORE_CONNECT_ENCRYPTION_KEY_PREVIOUS = '';
