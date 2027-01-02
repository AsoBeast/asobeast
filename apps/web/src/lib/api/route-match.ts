export type RouteMatch = (method: string, segments: string[]) => boolean;

export function matchesAnyOf(routes: readonly string[]): RouteMatch {
  const known = routes.map((route) => {
    const [method, path] = route.split(" ");
    return { method, parts: path.split("/") };
  });
  return (method, segments) =>
    known.some(
      (route) =>
        route.method === method &&
        route.parts.length === segments.length &&
        route.parts.every(
          (part, index) => part.startsWith(":") || part === segments[index],
        ),
    );
}
