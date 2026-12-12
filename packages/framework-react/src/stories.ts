import ts from "typescript";
import type { CodeDiagnostic, CodeStory } from "@fcc/contracts";
import { hasExportModifier, lineOf, parseSource } from "./ast.js";
import type { SourceFile } from "@fcc/core";

export const STORY_FILE = /\.stories\.(tsx|ts|jsx|js)$/;

export interface StoryOutput {
  stories: CodeStory[];
  diagnostics: CodeDiagnostic[];
}

/**
 * Reads Storybook Component Story Format (CSF 3) files:
 *   export default { title, component, ... }
 *   export const Primary = { args: { ... } }
 *   Primary.args = { ... }           (assigned after declaration)
 * Legacy `Template.bind({})` stories are recorded without args and reported as info.
 */
export function extractStories(file: SourceFile): StoryOutput {
  const sf = parseSource(file.path, file.content);
  const stories: CodeStory[] = [];
  const diagnostics: CodeDiagnostic[] = [];

  // Locate the default export's meta object (inline or via a local const).
  const locals = new Map<string, ts.Expression>();
  let meta: ts.ObjectLiteralExpression | undefined;
  for (const statement of sf.statements) {
    if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (ts.isIdentifier(decl.name) && decl.initializer) locals.set(decl.name.text, unwrap(decl.initializer));
      }
    }
  }
  for (const statement of sf.statements) {
    if (ts.isExportAssignment(statement) && !statement.isExportEquals) {
      const expr = unwrap(statement.expression);
      if (ts.isObjectLiteralExpression(expr)) meta = expr;
      else if (ts.isIdentifier(expr)) {
        const local = locals.get(expr.text);
        if (local && ts.isObjectLiteralExpression(local)) meta = local;
      }
    }
  }

  const title = meta ? stringProp(meta, "title") : undefined;
  const componentName = meta ? identifierProp(meta, "component") : undefined;

  // Args assigned after declaration: Primary.args = {...}
  const assignedArgs = new Map<string, string[]>();
  for (const statement of sf.statements) {
    if (!ts.isExpressionStatement(statement)) continue;
    const expr = statement.expression;
    if (
      ts.isBinaryExpression(expr) &&
      expr.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
      ts.isPropertyAccessExpression(expr.left) &&
      expr.left.name.text === "args" &&
      ts.isIdentifier(expr.left.expression) &&
      ts.isObjectLiteralExpression(unwrap(expr.right))
    ) {
      assignedArgs.set(expr.left.expression.text, argKeys(unwrap(expr.right) as ts.ObjectLiteralExpression));
    }
  }

  const addStory = (exportName: string, node: ts.Node, args: string[]): void => {
    stories.push({
      filePath: file.path,
      line: lineOf(sf, node),
      exportName,
      title,
      componentName,
      args,
    });
  };

  for (const statement of sf.statements) {
    if (ts.isVariableStatement(statement) && hasExportModifier(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue;
        const name = decl.name.text;
        const init = decl.initializer ? unwrap(decl.initializer) : undefined;
        let args: string[] = assignedArgs.get(name) ?? [];
        if (init && ts.isObjectLiteralExpression(init)) {
          const argsProp = findProperty(init, "args");
          if (argsProp && ts.isObjectLiteralExpression(unwrap(argsProp))) {
            args = argKeys(unwrap(argsProp) as ts.ObjectLiteralExpression);
          }
        } else if (init && ts.isCallExpression(init) && init.expression.getText(sf).endsWith(".bind")) {
          diagnostics.push({
            filePath: file.path,
            line: lineOf(sf, decl),
            severity: "info",
            message: `Story "${name}" uses Template.bind({}); its args are not read. Use an object story to list args.`,
          });
        }
        addStory(name, decl, args);
      }
    } else if (ts.isFunctionDeclaration(statement) && hasExportModifier(statement) && statement.name) {
      addStory(statement.name.text, statement, assignedArgs.get(statement.name.text) ?? []);
    }
  }

  if (!meta) {
    diagnostics.push({
      filePath: file.path,
      severity: "warning",
      message: "Story file has no recognisable default export (meta); titles and component links are unknown.",
    });
  }

  return { stories, diagnostics };
}

function unwrap(expr: ts.Expression): ts.Expression {
  let current = expr;
  while (ts.isAsExpression(current) || ts.isSatisfiesExpression(current) || ts.isParenthesizedExpression(current)) {
    current = current.expression;
  }
  return current;
}

function findProperty(obj: ts.ObjectLiteralExpression, key: string): ts.Expression | undefined {
  for (const prop of obj.properties) {
    if (ts.isPropertyAssignment(prop) && propName(prop.name) === key) return prop.initializer;
  }
  return undefined;
}

function propName(name: ts.PropertyName): string | undefined {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined;
}

function stringProp(obj: ts.ObjectLiteralExpression, key: string): string | undefined {
  const value = findProperty(obj, key);
  return value && (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) ? value.text : undefined;
}

function identifierProp(obj: ts.ObjectLiteralExpression, key: string): string | undefined {
  const value = findProperty(obj, key);
  if (!value) return undefined;
  const v = unwrap(value);
  return ts.isIdentifier(v) ? v.text : undefined;
}

function argKeys(obj: ts.ObjectLiteralExpression): string[] {
  const keys: string[] = [];
  for (const prop of obj.properties) {
    if ((ts.isPropertyAssignment(prop) || ts.isShorthandPropertyAssignment(prop)) && propName(prop.name)) {
      keys.push(propName(prop.name) as string);
    }
  }
  return keys;
}
