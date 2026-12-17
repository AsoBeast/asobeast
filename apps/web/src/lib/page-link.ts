interface LinkClick {
  button: number;
  metaKey: boolean;
  ctrlKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

interface PageLink {
  href: string;
  target: string;
  download: boolean;
}

const pageOf = ({ origin, pathname, search }: URL): string =>
  `${origin}${pathname}${search}`;

export function opensPageHere(
  click: LinkClick,
  link: PageLink,
  currentHref: string,
): boolean {
  if (click.button !== 0) return false;
  if (click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) {
    return false;
  }
  if (link.download || (link.target !== "" && link.target !== "_self")) {
    return false;
  }
  if (!URL.canParse(link.href)) return false;
  const target = new URL(link.href);
  const current = new URL(currentHref);
  if (target.origin !== current.origin) return false;
  return target.hash === "" || pageOf(target) !== pageOf(current);
}
