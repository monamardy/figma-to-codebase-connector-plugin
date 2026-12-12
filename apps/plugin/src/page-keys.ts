/**
 * Gives every page a key that is unique within the file. Figma allows two pages with the
 * same name, and the reader looks pages up by key, so a repeated name gets a suffix:
 * "Icons", "Icons (2)", "Icons (3)". Keys never collide with each other, even when a page
 * is literally named "Icons (2)".
 */
export function uniquePageKeys(names: readonly string[]): string[] {
  const used = new Set<string>();
  const keys: string[] = [];
  for (const name of names) {
    let key = name;
    for (let n = 2; used.has(key); n++) {
      key = `${name} (${n})`;
    }
    used.add(key);
    keys.push(key);
  }
  return keys;
}
