process.env.SMTP_HOST = '127.0.0.1';
process.env.SMTP_PORT = '1';
process.env.SMTP_FROM = 'asobeast <alerts@example.test>';
process.env.SIGNUP_SMTP_HOST = '127.0.0.1';
process.env.SIGNUP_SMTP_PORT = '2';
process.env.SIGNUP_SMTP_FROM = 'asobeast <hello@example.test>';

export const MAIN_RELAY = '127.0.0.1:1 ';
export const SIGNUP_RELAY = '127.0.0.1:2 ';
