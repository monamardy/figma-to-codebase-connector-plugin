/**
 * Normalizes a component or prop name so Figma and code names can be compared.
 * "Icon/Arrow" → "arrow", "Primary Button" → "primarybutton", "size" → "size".
 * Figma uses "/" for grouping, so only the last segment is the component's own name.
 */
export function normalizeName(raw: string): string {
  const lastSegment = raw.split("/").pop() ?? raw;
  return lastSegment.toLowerCase().replace(/[^a-z0-9]/g, "");
}
