export function cachedIn<V>(
  cache: Map<string, V>,
  key: string,
  limit: number,
  build: () => V,
): V {
  const cached = cache.get(key);
  if (cached !== undefined) return cached;
  if (cache.size >= limit) cache.clear();
  const value = build();
  cache.set(key, value);
  return value;
}
