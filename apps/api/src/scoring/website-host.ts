const withScheme = (website: string): string =>
  website.includes('://') ? website : `http://${website}`;

export const websiteHostOf = (website: string | undefined): string | null =>
  URL.parse(withScheme(website?.trim() ?? ''))?.hostname.replace(/\.$/, '') ||
  null;
