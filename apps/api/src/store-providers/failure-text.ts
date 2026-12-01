const WEB_ADDRESS = /\bhttps?:\/\/\S+/gi;

export const withoutAddresses = (message: string): string =>
  message.replace(WEB_ADDRESS, 'address');
