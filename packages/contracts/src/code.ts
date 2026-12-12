import { z } from "zod";
import { SCHEMA_VERSION } from "./version.js";

export const CodePropSchema = z.object({
  name: z.string().min(1),
  /** Type as written in source, e.g. "'sm' | 'md'". Absent when the type could not be read. */
  type: z.string().optional(),
  optional: z.boolean(),
  /** Default value as written in source (destructuring default), if any. */
  defaultValue: z.string().optional(),
});

/** A prop whose type is a union of string literals, e.g. size: "sm" | "md". */
export const CodeVariantSchema = z.object({
  prop: z.string().min(1),
  values: z.array(z.string()),
});

export const StylingApproachSchema = z.enum([
  "css-modules",
  "tailwind",
  "inline-style",
  "plain-classname",
]);

export const CodeStylingSchema = z.object({
  approaches: z.array(StylingApproachSchema).default([]),
  /** Stylesheet files imported by the component's file, e.g. "src/Button.module.css". */
  styleFiles: z.array(z.string()).default([]),
  /** Class names read from CSS Modules objects, e.g. styles.root → "root". */
  cssModuleClasses: z.array(z.string()).default([]),
  /** Literal class names written in className strings. */
  classNames: z.array(z.string()).default([]),
});

/**
 * A component found in the codebase. Framework-neutral: the adapter that
 * produced it is recorded in `adapterId`, so new frameworks add rows, not fields.
 */
export const CodeComponentSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  adapterId: z.string().min(1),
  filePath: z.string().min(1),
  line: z.number().int().positive(),
  /** True when the component is exported from its file (directly or via an export list). */
  exported: z.boolean(),
  exportNames: z.array(z.string()).default([]),
  /** How the component is declared: function, arrow function, class, or other. */
  declaration: z.enum(["function", "arrow", "class", "other"]),
  /** Higher-order wrappers around the component, e.g. ["forwardRef", "memo"]. */
  wrappers: z.array(z.string()).default([]),
  props: z.array(CodePropSchema).default([]),
  variants: z.array(CodeVariantSchema).default([]),
  styling: CodeStylingSchema.prefault({}),
  /** Other components rendered in this component's JSX, by name as written. */
  usesComponents: z.array(z.string()).default([]),
  /** Token references found in the file, e.g. "tokens.color.brand". */
  tokenRefs: z.array(z.string()).default([]),
  /** Facts that support this record, so reviewers can see why it was found. */
  evidence: z.array(z.string()).default([]),
  /** 0 to 1: how sure the extraction is that this is a real component. */
  confidence: z.number().min(0).max(1),
});

/** A Storybook Component Story Format (CSF) story export. */
export const CodeStorySchema = z.object({
  filePath: z.string().min(1),
  line: z.number().int().positive(),
  /** Export name of the story, e.g. "Primary". */
  exportName: z.string().min(1),
  /** The story's title from the default export's meta, e.g. "Components/Button". */
  title: z.string().optional(),
  /** Component referenced by meta.component, by name as written. */
  componentName: z.string().optional(),
  /** Keys of the story's args object, if it is a literal. */
  args: z.array(z.string()).default([]),
});

export const CodeDiagnosticSchema = z.object({
  filePath: z.string().min(1),
  line: z.number().int().positive().optional(),
  severity: z.enum(["info", "warning"]),
  message: z.string().min(1),
});

export const CodeTokenSchema = z.object({
  name: z.string().min(1),
  value: z.string().optional(),
  /** Where the token was read from, e.g. "css-variable", "json", "ts-object", plus the file path. */
  source: z.string().min(1),
});

/** Output of codebase analysis. Produced the same way for every connector and framework. */
export const CodeIndexSchema = z.object({
  schemaVersion: z.literal(SCHEMA_VERSION),
  connectorId: z.string().min(1),
  location: z.string().min(1),
  ref: z.string().min(1),
  framework: z.object({
    adapterId: z.string().min(1),
    name: z.string().min(1),
    version: z.string().optional(),
    confidence: z.number().min(0).max(1),
  }),
  filesScanned: z.number().int().nonnegative(),
  components: z.array(CodeComponentSchema),
  stories: z.array(CodeStorySchema).default([]),
  tokens: z.array(CodeTokenSchema),
  diagnostics: z.array(CodeDiagnosticSchema).default([]),
});

export type CodeProp = z.infer<typeof CodePropSchema>;
export type CodeVariant = z.infer<typeof CodeVariantSchema>;
export type StylingApproach = z.infer<typeof StylingApproachSchema>;
export type CodeStyling = z.infer<typeof CodeStylingSchema>;
export type CodeComponent = z.infer<typeof CodeComponentSchema>;
export type CodeStory = z.infer<typeof CodeStorySchema>;
export type CodeDiagnostic = z.infer<typeof CodeDiagnosticSchema>;
export type CodeToken = z.infer<typeof CodeTokenSchema>;
export type CodeIndex = z.infer<typeof CodeIndexSchema>;
