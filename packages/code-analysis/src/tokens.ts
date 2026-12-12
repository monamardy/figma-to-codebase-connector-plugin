import ts from "typescript";
import type { CodeToken } from "@fcc/contracts";
import type { SourceFile } from "@fcc/core";

/**
 * Framework-neutral design token extraction. Reads three sources:
 *  - CSS/SCSS custom properties:  --color-brand: #0a7;
 *  - JSON token files:            *.tokens.json, tokens.json
 *  - TS token objects:            export const tokens = { color: { brand: "#0a7" } }  (tokens.ts, *.tokens.ts)
 */
export function extractTokens(files: SourceFile[]): CodeToken[] {
  const tokens: CodeToken[] = [];
  for (const file of files) {
    if (/\.(css|scss|less)$/.test(file.path)) {
      tokens.push(...fromCssCustomProperties(file));
    } else if (isJsonTokenFile(file.path)) {
      tokens.push(...fromJsonTokens(file));
    } else if (isTsTokenFile(file.path)) {
      tokens.push(...fromTsTokens(file));
    }
  }
  return tokens;
}

const CSS_VARIABLE = /(^|[;{\s])--([a-zA-Z0-9_-]+)\s*:\s*([^;{}]+?)\s*(?=;|\}|$)/gm;

export function fromCssCustomProperties(file: SourceFile): CodeToken[] {
  const out: CodeToken[] = [];
  for (const match of file.content.matchAll(CSS_VARIABLE)) {
    const name = match[2];
    const value = match[3];
    if (name === undefined || value === undefined) continue;
    out.push({ name, value, source: `css-variable:${file.path}` });
  }
  return out;
}

function isJsonTokenFile(path: string): boolean {
  return /(^|\/)tokens?(\.[^/]+)?\.json$/.test(path) || /\.tokens\.json$/.test(path);
}

function isTsTokenFile(path: string): boolean {
  return /(^|\/)tokens?(\.[^/]+)?\.(ts|js)$/.test(path) || /\.tokens\.(ts|js)$/.test(path);
}

export function fromJsonTokens(file: SourceFile): CodeToken[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(file.content);
  } catch {
    return []; // Invalid JSON is skipped here; the analysis layer reports it as a diagnostic.
  }
  return flatten(parsed, []).map(([name, value]) => ({
    name,
    value,
    source: `json:${file.path}`,
  }));
}

/** Reads `export const X = { ... }` object literals whose leaves are string or number literals. */
export function fromTsTokens(file: SourceFile): CodeToken[] {
  const sf = ts.createSourceFile(file.path, file.content, ts.ScriptTarget.Latest, true);
  const out: CodeToken[] = [];

  for (const statement of sf.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    if (!statement.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) continue;
    for (const decl of statement.declarationList.declarations) {
      if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
      const literal = unwrapAsConst(decl.initializer);
      if (!ts.isObjectLiteralExpression(literal)) continue;
      out.push(
        ...objectLiteralLeaves(literal, []).map(([name, value]) => ({
          name,
          value,
          source: `ts-object:${file.path}`,
        })),
      );
    }
  }
  return out;
}

function unwrapAsConst(node: ts.Expression): ts.Expression {
  if (ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return unwrapAsConst(node.expression);
  return node;
}

function objectLiteralLeaves(node: ts.ObjectLiteralExpression, path: string[]): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  for (const prop of node.properties) {
    if (!ts.isPropertyAssignment(prop)) continue;
    const key = propertyKeyText(prop.name);
    if (key === undefined) continue;
    const nextPath = [...path, key];
    const value = unwrapAsConst(prop.initializer);
    if (ts.isObjectLiteralExpression(value)) {
      out.push(...objectLiteralLeaves(value, nextPath));
    } else if (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) {
      out.push([nextPath.join("."), value.text]);
    } else if (ts.isNumericLiteral(value)) {
      out.push([nextPath.join("."), value.text]);
    }
  }
  return out;
}

function propertyKeyText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return undefined;
}

function flatten(value: unknown, path: string[]): Array<[string, string]> {
  if (value !== null && typeof value === "object" && !Array.isArray(value)) {
    const node = value as Record<string, unknown>;
    // DTCG: a node with "$value" is one token. Its "$type", "$description" etc. are metadata, not tokens.
    if ("$value" in node) {
      const leaf = node.$value;
      return typeof leaf === "string" || typeof leaf === "number" ? [[path.join("."), String(leaf)]] : [];
    }
    return Object.entries(node)
      .filter(([key]) => !key.startsWith("$"))
      .flatMap(([key, child]) => flatten(child, [...path, key]));
  }
  if (typeof value === "string" || typeof value === "number") {
    return [[path.join("."), String(value)]];
  }
  return []; // Arrays and booleans are not tokens in this version.
}
