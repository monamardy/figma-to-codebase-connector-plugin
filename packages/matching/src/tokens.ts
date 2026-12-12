import { CodeIndexSchema, FigmaIndexSchema, type CodeIndex, type FigmaIndex } from "@fcc/contracts";

/**
 * Normalizes a token name so Figma variable names and code token names can be compared.
 * "color/brand/primary", "color-brand-primary", "colorBrandPrimary" → "color-brand-primary".
 */
export function normalizeTokenName(raw: string): string {
  return raw
    .replace(/([a-z0-9])([A-Z])/g, "$1-$2")
    .split(/[^A-Za-z0-9]+/)
    .filter((part) => part.length > 0)
    .map((part) => part.toLowerCase())
    .join("-");
}

export interface TokenMatch {
  figmaVariableId: string;
  figmaName: string;
  codeToken: string;
  codeSource: string;
}

export interface TokenResult {
  matches: TokenMatch[];
  /** Figma variables with no code token of the same normalized name. */
  unmatchedFigmaVariables: string[];
  /** Code tokens with no Figma variable of the same normalized name. */
  unmatchedCodeTokens: string[];
}

/**
 * Compares Figma variables with code tokens by normalized name only.
 * Values are not compared yet: the Figma index holds names and types, not resolved values.
 */
export function matchTokens(figmaInput: FigmaIndex, codeInput: CodeIndex): TokenResult {
  const figma = FigmaIndexSchema.parse(figmaInput);
  const code = CodeIndexSchema.parse(codeInput);

  const codeByName = new Map<string, { name: string; source: string }>();
  for (const token of code.tokens) {
    const key = normalizeTokenName(token.name);
    if (!codeByName.has(key)) codeByName.set(key, { name: token.name, source: token.source });
  }

  const matches: TokenMatch[] = [];
  const unmatchedFigmaVariables: string[] = [];
  const usedCodeKeys = new Set<string>();

  for (const variable of figma.variables) {
    const key = normalizeTokenName(variable.name);
    const hit = codeByName.get(key);
    if (hit) {
      usedCodeKeys.add(key);
      matches.push({
        figmaVariableId: variable.id,
        figmaName: variable.name,
        codeToken: hit.name,
        codeSource: hit.source,
      });
    } else {
      unmatchedFigmaVariables.push(variable.id);
    }
  }

  const unmatchedCodeTokens = [...codeByName.entries()]
    .filter(([key]) => !usedCodeKeys.has(key))
    .map(([, token]) => token.name);

  matches.sort((a, b) => a.figmaVariableId.localeCompare(b.figmaVariableId));
  return { matches, unmatchedFigmaVariables, unmatchedCodeTokens };
}
