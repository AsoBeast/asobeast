const WEBSITE_HOST = /^(?:https?:\/\/)?([^/?#:]+)/i;

export const websiteHostOf = (website: string | undefined): string | null =>
  WEBSITE_HOST.exec(website ?? '')?.[1].toLowerCase() ?? null;
