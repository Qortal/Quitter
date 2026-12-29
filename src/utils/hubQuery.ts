const HUB_CHROME_QUERY = new Set([
  'theme',
  'lang',
  'identifier',
  'time',
  'isManualNavigation',
]);

/** A query without what Hub adds to it (`theme`, `lang`, `identifier`, `time`). */
export function withoutHubQuery(search: string): string {
  const kept = new URLSearchParams();
  new URLSearchParams(search).forEach((value, key) => {
    if (!HUB_CHROME_QUERY.has(key)) kept.append(key, value);
  });
  const query = kept.toString();
  return query ? `?${query}` : '';
}
