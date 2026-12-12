import { z } from "zod";
import { SCHEMA_VERSION } from "./version.js";

/** How much of the Figma file was scanned. Default is "current-page". */
export const ScanScopeSchema = z.enum(["current-page", "selected-pages", "all-pages"]);
export type ScanScope = z.infer<typeof ScanScopeSchema>;

/** A variant axis of a component set, e.g. size: ["sm", "md"]. */
export const FigmaVariantGroupSchema = z.object({
  name: z.string().min(1),
  values: z.array(z.string()),
});

/** A non-variant component property, e.g. "Label" (TEXT) or "Show icon" (BOOLEAN). */
export const FigmaComponentPropertySchema = z.object({
  name: z.string().min(1),
  type: z.string().min(1),
  defaultValue: z.string().optional(),
});

/** A COMPONENT_SET node in Figma: the container for a group of variants. */
export const FigmaComponentSetSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  pageName: z.string(),
  description: z.string().default(""),
  variantGroups: z.array(FigmaVariantGroupSchema).default([]),
  properties: z.array(FigmaComponentPropertySchema).default([]),
  instanceCount: z.number().int().nonnegative().default(0),
});

/**
 * A COMPONENT node. Standalone, or a variant inside a component set.
 * `variantValues` holds this variant's own value per axis, e.g. { size: "sm" }.
 */
export const FigmaComponentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  pageName: z.string(),
  description: z.string().default(""),
  componentSetId: z.string().optional(),
  variantValues: z.record(z.string(), z.string()).default({}),
  properties: z.array(FigmaComponentPropertySchema).default([]),
  instanceCount: z.number().int().nonnegative().default(0),
});

export const FigmaVariableSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  collectionId: z.string(),
  resolvedType: z.enum(["COLOR", "FLOAT", "STRING", "BOOLEAN"]),
});

/** Output of the Figma extraction engine. Plain JSON only, no Figma node references. */
export const FigmaIndexSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  fileKey: z.string(),
  fileName: z.string(),
  scanScope: ScanScopeSchema,
  pagesScanned: z.array(z.string()),
  componentSets: z.array(FigmaComponentSetSchema),
  components: z.array(FigmaComponentSchema),
  variables: z.array(FigmaVariableSchema),
});

export type FigmaVariantGroup = z.infer<typeof FigmaVariantGroupSchema>;
export type FigmaComponentProperty = z.infer<typeof FigmaComponentPropertySchema>;
export type FigmaComponentSet = z.infer<typeof FigmaComponentSetSchema>;
export type FigmaComponent = z.infer<typeof FigmaComponentSchema>;
export type FigmaVariable = z.infer<typeof FigmaVariableSchema>;
export type FigmaIndex = z.infer<typeof FigmaIndexSchema>;
