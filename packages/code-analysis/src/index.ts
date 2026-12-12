import { CodeIndexSchema, SCHEMA_VERSION, type CodeIndex } from "@fcc/contracts";
import type { AnalysisResult } from "@fcc/core";
import { extractTokens } from "./tokens.js";

export { extractTokens, fromCssCustomProperties, fromJsonTokens, fromTsTokens } from "./tokens.js";

export interface BuildIndexOptions {
  connectorId: string;
  location: string;
  ref: string;
}

/**
 * Assembles the framework-neutral CodeIndex from a core analysis result.
 * Framework-specific facts come from the adapter's extraction; tokens are read here.
 */
export function buildCodeIndex(result: AnalysisResult, options: BuildIndexOptions): CodeIndex {
  const { snapshot, detection, extraction } = result;

  const framework = detection
    ? {
        adapterId: detection.adapterId,
        name: detection.adapterId,
        version: detection.version,
        confidence: detection.confidence,
      }
    : { adapterId: "none", name: "Unknown", confidence: 0 };

  return CodeIndexSchema.parse({
    schemaVersion: SCHEMA_VERSION,
    connectorId: options.connectorId,
    location: options.location,
    ref: options.ref,
    framework,
    filesScanned: snapshot.files.length,
    components: extraction.components,
    stories: extraction.stories,
    tokens: extractTokens(snapshot.files),
    diagnostics: extraction.diagnostics,
  });
}
