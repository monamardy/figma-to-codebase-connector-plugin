import ts from "typescript";
import type { CodeComponent, CodeDiagnostic, CodeStory } from "@fcc/contracts";
import type { FrameworkAdapter, FrameworkDetection, FrameworkExtraction, ProjectSnapshot, SourceFile } from "@fcc/core";
import { extractComponentsFromFile, type FileContext } from "./components.js";
import { parseSource, resolveRelative } from "./ast.js";
import { extractStories, STORY_FILE } from "./stories.js";

export { extractComponentsFromFile } from "./components.js";
export { extractStories } from "./stories.js";

const SOURCE_FILE = /\.(tsx|jsx|ts|js)$/;
const SKIPPED = /(\.d\.ts$|\.(test|spec)\.(tsx|ts|jsx|js)$|(^|\/)node_modules\/|(^|\/)dist\/|(^|\/)build\/)/;

/**
 * React adapter: detects React projects and extracts components, props, variants,
 * styling references, nested component usage, and Storybook stories.
 * It does not match anything against Figma; that is a later milestone.
 */
export const reactAdapter: FrameworkAdapter = {
  id: "react",
  displayName: "React",

  detect(project: ProjectSnapshot): FrameworkDetection {
    const deps = {
      ...(project.packageJson?.dependencies as Record<string, string> | undefined),
      ...(project.packageJson?.devDependencies as Record<string, string> | undefined),
    };
    const version = deps.react;
    if (version !== undefined) {
      return {
        adapterId: "react",
        matched: true,
        confidence: 0.9,
        version,
        reason: 'package.json declares a "react" dependency',
      };
    }
    return {
      adapterId: "react",
      matched: false,
      confidence: 0,
      reason: 'no "react" dependency in package.json',
    };
  },

  async extract(project: ProjectSnapshot): Promise<FrameworkExtraction> {
    const tailwind = usesTailwind(project);
    const components: CodeComponent[] = [];
    const stories: CodeStory[] = [];
    const diagnostics: CodeDiagnostic[] = [];

    for (const file of project.files) {
      if (!SOURCE_FILE.test(file.path) || SKIPPED.test(file.path)) continue;

      if (STORY_FILE.test(file.path)) {
        const out = extractStories(file);
        stories.push(...out.stories);
        diagnostics.push(...out.diagnostics);
        continue;
      }

      const ctx = buildFileContext(file, tailwind);
      const out = extractComponentsFromFile(ctx);
      components.push(...out.components);
      diagnostics.push(...out.diagnostics);
    }

    return { components: linkStylesheetTokens(components, project.files), stories, diagnostics };
  },
};

/**
 * Adds `var(--name)` references found in a component's imported stylesheets to its tokenRefs.
 * Token use in CSS is otherwise invisible to the TypeScript pass.
 */
export function linkStylesheetTokens(components: CodeComponent[], files: SourceFile[]): CodeComponent[] {
  const css = new Map(files.filter((f) => /\.(css|scss)$/.test(f.path)).map((f) => [f.path, f.content]));
  return components.map((component) => {
    const refs = new Set(component.tokenRefs);
    for (const path of component.styling.styleFiles) {
      for (const m of (css.get(path) ?? "").matchAll(/var\((--[a-zA-Z0-9_-]+)/g)) {
        if (m[1]) refs.add(m[1]);
      }
    }
    if (refs.size === component.tokenRefs.length) return component;
    return { ...component, tokenRefs: [...refs].sort() };
  });
}

function usesTailwind(project: ProjectSnapshot): boolean {
  const deps = {
    ...(project.packageJson?.dependencies as Record<string, string> | undefined),
    ...(project.packageJson?.devDependencies as Record<string, string> | undefined),
  };
  return "tailwindcss" in deps || project.files.some((f) => /(^|\/)tailwind\.config\.(js|cjs|mjs|ts)$/.test(f.path));
}

function buildFileContext(file: SourceFile, tailwind: boolean): FileContext {
  const sf = parseSource(file.path, file.content);
  const styleImports: FileContext["styleImports"] = [];
  const tokenIdentifiers = new Set<string>();

  for (const statement of sf.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const specifier = statement.moduleSpecifier.text;
    const clause = statement.importClause;

    if (/\.(css|scss|less)$/.test(specifier)) {
      const resolved = resolveRelative(file.path, specifier) ?? specifier;
      const local = clause?.name?.text ?? null;
      styleImports.push({ local, path: resolved, isModule: /\.module\.(css|scss|less)$/.test(specifier) });
      continue;
    }
    if (/token/i.test(specifier) && clause) {
      if (clause.name) tokenIdentifiers.add(clause.name.text);
      const named = clause.namedBindings;
      if (named && "elements" in named) {
        for (const el of named.elements) tokenIdentifiers.add(el.name.text);
      } else if (named) {
        tokenIdentifiers.add(named.name.text);
      }
    }
  }

  return { filePath: file.path, sf, styleImports, tokenIdentifiers, tailwind };
}

