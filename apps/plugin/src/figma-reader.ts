import type { FigmaComponentProperty, FigmaVariantGroup } from "@fcc/contracts";
import type { FigmaReader, RawComponent, RawComponentSet, RawPage, RawVariable } from "@fcc/figma-extract";
import { uniquePageKeys } from "./page-keys.js";

/** Problems skipped during the current scan (Figma refused to read some nodes). */
let scanWarnings: string[] = [];

/** Returns the warnings collected since the last call, and clears them. */
export function takeScanWarnings(): string[] {
  const taken = scanWarnings;
  scanWarnings = [];
  return taken;
}

/**
 * Reads one Figma property. Figma throws for some broken nodes (for example a component
 * set that "has existing errors"); the scan records a warning and continues without it.
 */
function safeRead<T>(label: string, read: () => T, fallback: T): T {
  try {
    return read();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    scanWarnings.push(`${label}: ${reason}`);
    return fallback;
  }
}

/**
 * Figma Plugin API adapter. Runs on the plugin main thread only.
 * Documents run in "dynamic-page" mode (see manifest.json), so pages are loaded
 * on demand and document-wide calls are only made after loadAllPagesAsync().
 */
export function createPluginFigmaReader(): FigmaReader {
  // Pages are identified by a key that is unique in the file (see page-keys.ts).
  const pages = (): { key: string; node: PageNode }[] => {
    const nodes = [...figma.root.children];
    const keys = uniquePageKeys(nodes.map((page) => page.name));
    return nodes.map((node, i) => ({ key: keys[i] ?? node.name, node }));
  };

  return {
    fileKey: figma.fileKey ?? "unknown-file",
    fileName: figma.root.name,
    currentPageName: pages().find((p) => p.node.id === figma.currentPage.id)?.key ?? figma.currentPage.name,

    listPageNames(): string[] {
      return pages().map((page) => page.key);
    },

    async loadAllPages(): Promise<void> {
      await figma.loadAllPagesAsync();
    },

    async readPage(pageKey: string): Promise<RawPage> {
      const found = pages().find((p) => p.key === pageKey);
      if (!found) throw new Error(`Page not found: ${pageKey}`);
      const page = found.node;
      const name = found.key;

      // Other pages must be loaded before their children can be read.
      await page.loadAsync();

      const nodes = page.findAllWithCriteria({
        types: ["COMPONENT_SET", "COMPONENT", "INSTANCE"],
      });

      const componentSets: RawComponentSet[] = [];
      const components: RawComponent[] = [];
      const instanceMainComponentIds: string[] = [];

      for (const node of nodes) {
        if (node.type === "COMPONENT_SET") {
          componentSets.push({
            id: node.id,
            name: node.name,
            description: node.description,
            variantGroups: readVariantGroups(
              safeRead(`variants of "${node.name}"`, () => node.variantGroupProperties, undefined),
            ),
            properties: readPropertyDefinitions(
              safeRead(`properties of "${node.name}"`, () => node.componentPropertyDefinitions, undefined),
            ),
          });
        } else if (node.type === "COMPONENT") {
          const componentSetId = node.parent?.type === "COMPONENT_SET" ? node.parent.id : undefined;
          components.push({
            id: node.id,
            name: node.name,
            description: node.description,
            componentSetId,
            variantValues: safeRead(`variants of "${node.name}"`, () => node.variantProperties, undefined) ?? {},
            // Figma throws if a variant child (a component inside a set) is asked for its
            // definitions; the set's own definitions already cover them.
            properties: componentSetId
              ? []
              : readPropertyDefinitions(
                  safeRead(`properties of "${node.name}"`, () => node.componentPropertyDefinitions, undefined),
                ),
          });
        } else if (node.type === "INSTANCE") {
          // Async, because the main component may live in another file or on an unloaded page.
          const main = await node.getMainComponentAsync();
          if (main) instanceMainComponentIds.push(main.id);
        }
      }

      return { name, componentSets, components, instanceMainComponentIds };
    },

    async readVariables(): Promise<RawVariable[]> {
      const variables = await figma.variables.getLocalVariablesAsync();
      const result: RawVariable[] = [];
      for (const v of variables) {
        if (isSupportedType(v.resolvedType)) {
          result.push({
            id: v.id,
            name: v.name,
            collectionId: v.variableCollectionId,
            resolvedType: v.resolvedType,
          });
        }
      }
      return result;
    },
  };
}

function isSupportedType(type: string): type is RawVariable["resolvedType"] {
  return type === "COLOR" || type === "FLOAT" || type === "STRING" || type === "BOOLEAN";
}

function readVariantGroups(
  groups: { [property: string]: { values: readonly string[] } } | undefined,
): FigmaVariantGroup[] {
  if (!groups) return [];
  return Object.entries(groups).map(([name, group]) => ({ name, values: [...group.values] }));
}

function readPropertyDefinitions(
  definitions: ComponentPropertyDefinitions | undefined,
): FigmaComponentProperty[] {
  if (!definitions) return [];
  return Object.entries(definitions)
    .filter(([, def]) => def.type !== "VARIANT") // variants are reported as variant groups instead
    .map(([name, def]) => ({
      name,
      type: def.type,
      defaultValue: def.defaultValue === undefined ? undefined : String(def.defaultValue),
    }));
}
