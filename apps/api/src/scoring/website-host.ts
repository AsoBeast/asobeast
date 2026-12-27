import { domainToUnicode } from 'node:url';

const withScheme = (website: string): string =>
  website.includes('://') ? website : `http://${website}`;

export const websiteHostOf = (website: string | undefined): string | null => {
  const host = URL.parse(withScheme(website?.trim() ?? ''))?.hostname ?? '';
  return domainToUnicode(host.replace(/\.$/, '')) || null;
};
