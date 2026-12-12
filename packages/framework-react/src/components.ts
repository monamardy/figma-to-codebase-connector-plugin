import ts from "typescript";
import type { CodeComponent, CodeDiagnostic, CodeProp, CodeVariant, StylingApproach } from "@fcc/contracts";
import { containsJsx, hasDefaultModifier, hasExportModifier, isInnerPropertyAccess, lineOf, returnsJsx, walk } from "./ast.js";

const FORWARD_WRAPPERS = new Set(["forwardRef", "memo", "React.forwardRef", "React.memo"]);
const COMPONENT_TYPE_WRAPPERS = new Set(["FC", "FunctionComponent", "VFC", "React.FC", "React.FunctionComponent", "React.VFC"]);
const CLASS_BASES = new Set(["Component", "PureComponent", "React.Component", "React.PureComponent"]);

export interface FileContext {
  filePath: string;
  sf: ts.SourceFile;
  /** Stylesheet imports: local identifier (or null for side-effect imports) → resolved stylesheet path. */
  styleImports: Array<{ local: string | null; path: string; isModule: boolean }>;
  /** Local identifiers that come from a token module. */
  tokenIdentifiers: Set<string>;
  tailwind: boolean;
}

export interface ComponentExtractionOutput {
  components: CodeComponent[];
  diagnostics: CodeDiagnostic[];
}

/** Local declarations needed to resolve types by name within one file. */
interface LocalTypes {
  interfaces: Map<string, ts.InterfaceDeclaration>;
  aliases: Map<string, ts.TypeAliasDeclaration>;
  /** Top-level `const x = { ... }` object literals, for `keyof typeof x`. */
  objects: Map<string, ts.ObjectLiteralExpression>;
}

/** Entry point for one parsed file: finds React components and their facts. */
export function extractComponentsFromFile(ctx: FileContext): ComponentExtractionOutput {
  const { sf, filePath } = ctx;
  const diagnostics: CodeDiagnostic[] = [];
  const types = collectLocalTypes(sf);
  const exportMap = collectExports(sf);

  type Candidate = {
    name: string;
    node: ts.Node;
    declaration: CodeComponent["declaration"];
    wrappers: string[];
    propsSource: ts.TypeNode | undefined;
    propsParam: ts.ParameterDeclaration | undefined;
    fn: ts.FunctionLikeDeclaration | ts.ArrowFunction | undefined;
    classDecl: ts.ClassDeclaration | undefined;
    nameNode: ts.Node;
  };

  const candidates: Candidate[] = [];
  const wrapperAliases = new Map<string, { target: string; wrappers: string[] }>();

  for (const statement of sf.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name && /^[A-Z]/.test(statement.name.text)) {
      if (returnsJsx(statement)) {
        candidates.push({
          name: statement.name.text,
          node: statement,
          declaration: "function",
          wrappers: [],
          propsSource: undefined,
          propsParam: statement.parameters[0],
          fn: statement,
          classDecl: undefined,
          nameNode: statement.name,
        });
      }
    } else if (ts.isClassDeclaration(statement) && statement.name && /^[A-Z]/.test(statement.name.text)) {
      if (isReactClass(statement) && statement.members.some((m) => ts.isMethodDeclaration(m) && m.name.getText(sf) === "render")) {
        candidates.push({
          name: statement.name.text,
          node: statement,
          declaration: "class",
          wrappers: [],
          propsSource: heritageProps(statement),
          propsParam: undefined,
          fn: undefined,
          classDecl: statement,
          nameNode: statement.name,
        });
      }
    } else if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !/^[A-Z]/.test(decl.name.text) || !decl.initializer) continue;
        const name = decl.name.text;
        const { inner, wrappers, typeArgs } = unwrapWrappers(decl.initializer);

        if (ts.isIdentifier(inner)) {
          // const Fancy = memo(Base): an alias. Its props and styling come from Base.
          if (wrappers.length > 0) wrapperAliases.set(name, { target: inner.text, wrappers });
          continue;
        }
        if (ts.isArrowFunction(inner) || ts.isFunctionExpression(inner)) {
          if (!returnsJsx(inner)) continue;
          candidates.push({
            name,
            node: statement,
            declaration: ts.isArrowFunction(inner) ? "arrow" : "function",
            wrappers,
            propsSource: typeArgs.length > 0 ? wrapperPropsType(typeArgs) : decl.type,
            propsParam: inner.parameters[0],
            fn: inner,
            classDecl: undefined,
            nameNode: decl.name,
          });
        }
      }
    }
  }

  // Also record components declared as `const X: FC<Props> = (props) => ...` (typed variable).
  // The branch above already covers it through the initializer; nothing more is needed here.

  const components: CodeComponent[] = [];

  for (const c of candidates) {
    const exportInfo = exportMap.get(c.name);
    const exported = exportInfo !== undefined;
    const exportNames = exportInfo ? [...exportInfo] : [];

    const evidence: string[] = [`name starts with uppercase: ${c.name}`];
    if (c.declaration === "class") evidence.push("extends React Component with a render method");
    else evidence.push("returns JSX");
    if (c.wrappers.length > 0) evidence.push(`wrapped in ${c.wrappers.join(", ")}`);
    if (exported) evidence.push(`exported as ${exportNames.join(", ")}`);
    else evidence.push("not exported from this file");

    // Props
    const propsResult = readProps(c.propsSource, c.propsParam, types, sf, filePath, diagnostics, c.name, c.node);
    if (propsResult.resolvedFrom) evidence.push(`props from ${propsResult.resolvedFrom}`);
    if (propsResult.unresolved) evidence.push("props type unresolved");

    // Variants from literal-union props
    const variants: CodeVariant[] = [];
    for (const prop of propsResult.props) {
      const values = prop.typeNode ? literalUnionValues(prop.typeNode, types, 0) : null;
      if (values && values.length > 0) {
        variants.push({ prop: prop.name, values });
        evidence.push(`variant union on ${prop.name}: ${values.join(" | ")}`);
      }
    }

    // Styling and token references inside the component body
    const bodyNode: ts.Node = c.fn ?? c.classDecl ?? c.node;
    const styling = readStyling(bodyNode, ctx, diagnostics);
    const tokenRefs = readTokenRefs(bodyNode, ctx);
    const usesComponents = readUsedComponents(bodyNode, c.name);

    if (styling.styleFiles.length > 0) evidence.push(`imports stylesheet(s): ${styling.styleFiles.join(", ")}`);
    if (tokenRefs.length > 0) evidence.push(`token references: ${tokenRefs.slice(0, 5).join(", ")}`);

    const props: CodeProp[] = propsResult.props.map(({ typeNode: _typeNode, ...p }) => p);

    components.push({
      id: `${filePath}#${c.name}`,
      name: c.name,
      adapterId: "react",
      filePath,
      line: lineOf(sf, c.nameNode),
      exported,
      exportNames,
      declaration: c.declaration,
      wrappers: c.wrappers,
      props,
      variants,
      styling,
      usesComponents,
      tokenRefs,
      evidence,
      confidence: 0,
    });
  }

  // Aliases (memo(Base) assigned to a new name): attach wrappers to the target and record the alias as an export name.
  for (const [alias, { target, wrappers }] of wrapperAliases) {
    const found = components.find((c) => c.name === target);
    if (found) {
      found.wrappers = [...new Set([...found.wrappers, ...wrappers])];
      found.evidence.push(`${alias} = ${wrappers.join("(")}(${target}) alias`);
      const aliasExports = exportMap.get(alias);
      if (aliasExports) found.exportNames = [...new Set([...found.exportNames, ...aliasExports])];
      if (aliasExports) found.exported = true;
    }
  }

  // Confidence is set once all export information (including aliases) is known.
  for (const c of components) {
    const unresolvedProps = c.evidence.some((e) => e.startsWith("props type unresolved"));
    c.confidence = c.exported ? (unresolvedProps ? 0.85 : 0.95) : 0.7;
  }

  // Default exports of anonymous components cannot be named reliably.
  for (const statement of sf.statements) {
    if (ts.isExportAssignment(statement) && !statement.isExportEquals && !ts.isIdentifier(statement.expression)) {
      if (containsJsx(statement.expression)) {
        diagnostics.push({
          filePath,
          line: lineOf(sf, statement),
          severity: "info",
          message: "Anonymous default export of JSX is not recorded as a component; give it a name.",
        });
      }
    }
  }

  return { components, diagnostics };
}

function isReactClass(decl: ts.ClassDeclaration): boolean {
  return (decl.heritageClauses ?? []).some((h) =>
    h.types.some((t) => CLASS_BASES.has(t.expression.getText())),
  );
}

function heritageProps(decl: ts.ClassDeclaration): ts.TypeNode | undefined {
  for (const clause of decl.heritageClauses ?? []) {
    for (const t of clause.types) {
      if (CLASS_BASES.has(t.expression.getText())) return t.typeArguments?.[0];
    }
  }
  return undefined;
}

/** forwardRef<Ref, Props> → Props is the second type argument. FC<Props> → first. */
function wrapperPropsType(typeArgs: ts.TypeNode[]): ts.TypeNode | undefined {
  return typeArgs.length >= 2 ? typeArgs[1] : typeArgs[0];
}

/**
 * Unwraps forwardRef/memo calls and FC<Props> type annotations.
 * Returns the innermost expression and any explicit type arguments.
 */
function unwrapWrappers(expr: ts.Expression): { inner: ts.Expression; wrappers: string[]; typeArgs: ts.TypeNode[] } {
  const wrappers: string[] = [];
  let typeArgs: ts.TypeNode[] = [];
  let current = expr;
  for (;;) {
    while (ts.isParenthesizedExpression(current) || ts.isAsExpression(current) || ts.isSatisfiesExpression(current)) {
      current = current.expression;
    }
    if (ts.isCallExpression(current) && FORWARD_WRAPPERS.has(current.expression.getText())) {
      wrappers.push(current.expression.getText().replace(/^React\./, ""));
      if (current.typeArguments) typeArgs = [...current.typeArguments];
      const first = current.arguments[0];
      if (!first) break;
      current = first;
      continue;
    }
    break;
  }
  return { inner: current, wrappers, typeArgs };
}

function collectLocalTypes(sf: ts.SourceFile): LocalTypes {
  const interfaces = new Map<string, ts.InterfaceDeclaration>();
  const aliases = new Map<string, ts.TypeAliasDeclaration>();
  const objects = new Map<string, ts.ObjectLiteralExpression>();
  for (const statement of sf.statements) {
    if (ts.isInterfaceDeclaration(statement)) interfaces.set(statement.name.text, statement);
    if (ts.isTypeAliasDeclaration(statement)) aliases.set(statement.name.text, statement);
    if (ts.isVariableStatement(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue;
        const init = ts.isAsExpression(decl.initializer) ? decl.initializer.expression : decl.initializer;
        if (ts.isObjectLiteralExpression(init)) objects.set(decl.name.text, init);
      }
    }
  }
  return { interfaces, aliases, objects };
}

/** Maps a local declaration name to the export names it is exposed under ("default" included). */
function collectExports(sf: ts.SourceFile): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const add = (local: string, exported: string): void => {
    const list = map.get(local) ?? [];
    if (!list.includes(exported)) list.push(exported);
    map.set(local, list);
  };

  for (const statement of sf.statements) {
    if ((ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement)) && statement.name) {
      if (hasExportModifier(statement)) add(statement.name.text, hasDefaultModifier(statement) ? "default" : statement.name.text);
    } else if (ts.isVariableStatement(statement) && hasExportModifier(statement)) {
      for (const decl of statement.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) add(decl.name.text, decl.name.text);
      }
    } else if (ts.isExportAssignment(statement) && !statement.isExportEquals && ts.isIdentifier(statement.expression)) {
      add(statement.expression.text, "default");
    } else if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      for (const el of statement.exportClause.elements) {
        add((el.propertyName ?? el.name).text, el.name.text);
      }
    }
  }
  return map;
}

interface PropEntry extends CodeProp {
  typeNode?: ts.TypeNode | undefined;
}

interface PropsRead {
  props: PropEntry[];
  resolvedFrom: string | undefined;
  unresolved: boolean;
}

function readProps(
  typeSource: ts.TypeNode | undefined,
  param: ts.ParameterDeclaration | undefined,
  types: LocalTypes,
  sf: ts.SourceFile,
  filePath: string,
  diagnostics: CodeDiagnostic[],
  componentName: string,
  anchor: ts.Node,
): PropsRead {
  const props = new Map<string, PropEntry>();
  let resolvedFrom: string | undefined;
  let unresolved = false;

  // 1. Declared props type
  const declaredType = typeSource ?? param?.type;
  if (declaredType) {
    const members = resolveMembers(unwrapComponentType(declaredType), types, sf, filePath, diagnostics, new Set());
    if (members.unresolvedName) {
      unresolved = true;
      diagnostics.push({
        filePath,
        line: lineOf(sf, declaredType),
        severity: "warning",
        message: `Props type "${members.unresolvedName}" is not declared in this file; only destructured props are listed.`,
      });
    } else if (members.found) {
      resolvedFrom = declaredType.getText(sf);
    }
    for (const m of members.members) {
      props.set(m.name, { name: m.name, type: m.type, optional: m.optional, typeNode: m.typeNode });
    }
  }

  // 2. Destructured parameter: adds props that the type did not declare, and records defaults.
  if (param && ts.isObjectBindingPattern(param.name)) {
    for (const el of param.name.elements) {
      if (el.dotDotDotToken) {
        diagnostics.push({
          filePath,
          line: lineOf(sf, el),
          severity: "info",
          message: "Rest props (...rest) are spread; props not listed in the type are not extracted.",
        });
        continue;
      }
      const key = el.propertyName ? propertyText(el.propertyName) : ts.isIdentifier(el.name) ? el.name.text : undefined;
      if (!key) continue;
      const existing = props.get(key);
      const defaultValue = el.initializer?.getText(sf);
      if (existing) {
        if (defaultValue !== undefined) existing.defaultValue = defaultValue;
        existing.optional = existing.optional || defaultValue !== undefined;
      } else {
        props.set(key, { name: key, optional: defaultValue !== undefined, defaultValue });
      }
    }
  } else if (!declaredType) {
    // `(props) => ...` or a class with no props type: nothing reliable to list.
    unresolved = true;
    diagnostics.push({
      filePath,
      line: lineOf(sf, anchor),
      severity: "info",
      message: `Component "${componentName}" declares no props type; its props are not extracted.`,
    });
  }

  return {
    props: [...props.values()],
    resolvedFrom,
    unresolved,
  };
}

/** FC<Props> / React.FC<Props> → Props. Otherwise the node unchanged. */
function unwrapComponentType(node: ts.TypeNode): ts.TypeNode {
  if (ts.isTypeReferenceNode(node) && COMPONENT_TYPE_WRAPPERS.has(node.typeName.getText())) {
    return node.typeArguments?.[0] ?? node;
  }
  return node;
}

interface MemberRead {
  name: string;
  type: string;
  optional: boolean;
  typeNode: ts.TypeNode | undefined;
}

interface MembersResult {
  members: MemberRead[];
  found: boolean;
  unresolvedName?: string;
}

function resolveMembers(
  node: ts.TypeNode,
  types: LocalTypes,
  sf: ts.SourceFile,
  filePath: string,
  diagnostics: CodeDiagnostic[],
  seen: Set<string>,
): MembersResult {
  if (ts.isTypeLiteralNode(node)) {
    return { members: readTypeMembers(node.members, sf), found: true };
  }
  if (ts.isIntersectionTypeNode(node)) {
    const result: MembersResult = { members: [], found: true };
    for (const part of node.types) {
      const sub = resolveMembers(part, types, sf, filePath, diagnostics, seen);
      result.members.push(...sub.members);
      if (sub.unresolvedName) result.unresolvedName = sub.unresolvedName;
    }
    return result;
  }
  if (ts.isTypeReferenceNode(node)) {
    return resolveByName(node.typeName.getText(sf), types, sf, filePath, diagnostics, seen);
  }
  return { members: [], found: false, unresolvedName: node.getText(sf) };
}

/** Resolves a type name declared in this file (interface, with its local base interfaces, or alias). */
function resolveByName(
  name: string,
  types: LocalTypes,
  sf: ts.SourceFile,
  filePath: string,
  diagnostics: CodeDiagnostic[],
  seen: Set<string>,
): MembersResult {
  if (seen.has(name)) return { members: [], found: false };
  seen.add(name);

  const iface = types.interfaces.get(name);
  if (iface) {
    const result: MembersResult = { members: readTypeMembers(iface.members, sf), found: true };
    for (const heritage of iface.heritageClauses ?? []) {
      for (const base of heritage.types) {
        const sub = resolveByName(base.expression.getText(sf), types, sf, filePath, diagnostics, seen);
        result.members.push(...sub.members);
        if (sub.unresolvedName) result.unresolvedName = sub.unresolvedName;
      }
    }
    return result;
  }
  const alias = types.aliases.get(name);
  if (alias) return resolveMembers(alias.type, types, sf, filePath, diagnostics, seen);

  return { members: [], found: false, unresolvedName: name };
}

function readTypeMembers(members: ts.NodeArray<ts.TypeElement>, sf: ts.SourceFile): MemberRead[] {
  const out: MemberRead[] = [];
  for (const m of members) {
    if (ts.isPropertySignature(m) || ts.isMethodSignature(m)) {
      const name = propertyText(m.name);
      if (!name) continue;
      out.push({
        name,
        type: m.type ? m.type.getText(sf) : "any",
        optional: m.questionToken !== undefined,
        typeNode: m.type,
      });
    }
  }
  return out;
}

function propertyText(name: ts.PropertyName): string | undefined {
  if (ts.isIdentifier(name) || ts.isStringLiteral(name) || ts.isNumericLiteral(name)) return name.text;
  return undefined;
}

/**
 * Values of a union of string literals, e.g. 'sm' | 'md' (optionally with undefined/null).
 * Follows local type aliases. Returns null if the type is not purely string literals.
 */
export function literalUnionValues(node: ts.TypeNode, types: LocalTypes, depth: number): string[] | null {
  if (depth > 5) return null;
  if (ts.isParenthesizedTypeNode(node)) return literalUnionValues(node.type, types, depth + 1);
  if (ts.isLiteralTypeNode(node) && ts.isStringLiteral(node.literal)) return [node.literal.text];
  if (ts.isUnionTypeNode(node)) {
    const values: string[] = [];
    for (const member of node.types) {
      if (member.kind === ts.SyntaxKind.UndefinedKeyword || member.kind === ts.SyntaxKind.NullKeyword) continue;
      const sub = literalUnionValues(member, types, depth + 1);
      if (!sub) return null;
      values.push(...sub);
    }
    return [...new Set(values)];
  }
  if (ts.isTypeReferenceNode(node)) {
    const alias = types.aliases.get(node.typeName.getText());
    if (alias) return literalUnionValues(alias.type, types, depth + 1);
  }
  // keyof typeof paths, where paths is an object literal in the same file: its keys are the values.
  if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.KeyOfKeyword && ts.isTypeQueryNode(node.type)) {
    const object = types.objects.get(node.type.exprName.getText());
    if (!object) return null;
    const keys: string[] = [];
    for (const prop of object.properties) {
      if (!prop.name || !(ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name))) return null;
      keys.push(prop.name.text);
    }
    return [...new Set(keys)];
  }
  return null;
}

function readStyling(
  body: ts.Node,
  ctx: FileContext,
  diagnostics: CodeDiagnostic[],
): { approaches: StylingApproach[]; styleFiles: string[]; cssModuleClasses: string[]; classNames: string[] } {
  const approaches = new Set<StylingApproach>();
  const styleFiles = new Set<string>();
  const cssModuleClasses = new Set<string>();
  const classNames = new Set<string>();

  const moduleLocals = new Set(
    ctx.styleImports.filter((s) => s.isModule && s.local).map((s) => s.local as string),
  );
  walk(body, (node) => {
    // styles.root
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.expression) && moduleLocals.has(node.expression.text)) {
      cssModuleClasses.add(node.name.text);
      approaches.add("css-modules");
      styleFiles.add(styleFileFor(ctx, node.expression.text));
    }
    // styles["root"] or styles[variant]
    if (ts.isElementAccessExpression(node) && ts.isIdentifier(node.expression) && moduleLocals.has(node.expression.text)) {
      approaches.add("css-modules");
      styleFiles.add(styleFileFor(ctx, node.expression.text));
      if (ts.isStringLiteral(node.argumentExpression)) {
        cssModuleClasses.add(node.argumentExpression.text);
      } else {
        diagnostics.push({
          filePath: ctx.filePath,
          line: lineOf(ctx.sf, node),
          severity: "warning",
          message: `Dynamic CSS Modules key "${node.argumentExpression.getText(ctx.sf)}" cannot be resolved statically.`,
        });
      }
    }
    // className="a b" or className={`a ${x}`}
    if (ts.isJsxAttribute(node) && node.name.getText(ctx.sf) === "className" && node.initializer) {
      const init = node.initializer;
      if (ts.isStringLiteral(init)) {
        for (const cls of init.text.split(/\s+/).filter(Boolean)) classNames.add(cls);
        approaches.add(ctx.tailwind ? "tailwind" : "plain-classname");
      } else if (ts.isJsxExpression(init) && init.expression) {
        const expr = init.expression;
        if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) {
          for (const cls of expr.text.split(/\s+/).filter(Boolean)) classNames.add(cls);
          approaches.add(ctx.tailwind ? "tailwind" : "plain-classname");
        } else if (!expressionMentionsModule(expr, moduleLocals)) {
          diagnostics.push({
            filePath: ctx.filePath,
            line: lineOf(ctx.sf, node),
            severity: "info",
            message: "Dynamic className expression is not analysed.",
          });
        }
      }
    }
    // style={{ ... }}
    if (ts.isJsxAttribute(node) && node.name.getText(ctx.sf) === "style") {
      approaches.add("inline-style");
    }
  });

  // Plain stylesheet imports (no module) still count as styling for the component file.
  for (const s of ctx.styleImports) {
    if (!s.isModule) styleFiles.add(s.path);
  }
  if (styleFiles.size > 0 && approaches.size === 0) approaches.add("plain-classname");

  return {
    approaches: [...approaches],
    styleFiles: [...styleFiles],
    cssModuleClasses: [...cssModuleClasses].sort(),
    classNames: [...classNames].sort(),
  };
}

function expressionMentionsModule(expr: ts.Expression, locals: Set<string>): boolean {
  let found = false;
  walk(expr, (n) => {
    if (ts.isIdentifier(n) && locals.has(n.text)) found = true;
  });
  return found;
}

function styleFileFor(ctx: FileContext, local: string): string {
  return ctx.styleImports.find((s) => s.local === local)?.path ?? "";
}

function readTokenRefs(body: ts.Node, ctx: FileContext): string[] {
  const refs = new Set<string>();
  walk(body, (node) => {
    if (ts.isPropertyAccessExpression(node) && !isInnerPropertyAccess(node)) {
      const root = rootIdentifier(node);
      if (root && ctx.tokenIdentifiers.has(root)) refs.add(node.getText(ctx.sf));
    }
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node)) {
      for (const m of node.text.matchAll(/var\((--[a-zA-Z0-9_-]+)\)/g)) {
        if (m[1]) refs.add(m[1]);
      }
    }
  });
  return [...refs].sort();
}

function rootIdentifier(node: ts.Expression): string | undefined {
  let current: ts.Expression = node;
  while (ts.isPropertyAccessExpression(current)) current = current.expression;
  return ts.isIdentifier(current) ? current.text : undefined;
}

function readUsedComponents(body: ts.Node, self: string): string[] {
  const used = new Set<string>();
  walk(body, (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText();
      if (/^[A-Z]/.test(tag) && tag !== self) used.add(tag);
    }
  });
  return [...used].sort();
}
