/**
 * A fediverse username from someone's name: "Andrew O'Brien" → "andrew_obrien".
 * `taken` says whether a candidate is in use; a number is added until one is free.
 */
export function suggestUsername(
  name: string,
  taken: (candidate: string) => boolean,
): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/['’]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24) || 'cook';
  if (!taken(base)) return base;
  for (let n = 2; n < 10_000; n++) {
    const candidate = `${base}${n}`;
    if (!taken(candidate)) return candidate;
  }
  return `${base}_${Date.now().toString(36)}`.slice(0, 30);
}
