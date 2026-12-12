import { z } from "zod";
import { FigmaIndexSchema, ScanScopeSchema } from "./figma.js";

/**
 * Typed messages between the plugin UI (iframe) and the plugin main thread.
 * Every message crossing the boundary is parsed with these schemas on arrival.
 */
export const UiToMainMessageSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("figma/scan"), scope: ScanScopeSchema }),
  z.object({ type: z.literal("ui/close") }),
  /** Saves a string under a key in the plugin storage of this user (not the Figma file). */
  z.object({ type: z.literal("storage/save"), key: z.string().min(1).max(200), value: z.string().max(2_000_000) }),
  z.object({ type: z.literal("storage/load"), key: z.string().min(1).max(200) }),
]);

export const MainToUiMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("figma/scan-complete"),
    index: FigmaIndexSchema,
    /** Wall-clock time the scan took on the main thread, in milliseconds. */
    durationMs: z.number().nonnegative().optional(),
    /** Nodes Figma refused to read; the scan continued without them. */
    warnings: z.array(z.string()).optional(),
  }),
  z.object({ type: z.literal("figma/error"), message: z.string() }),
  z.object({ type: z.literal("storage/loaded"), key: z.string(), value: z.string().nullable() }),
]);

export type UiToMainMessage = z.infer<typeof UiToMainMessageSchema>;
export type MainToUiMessage = z.infer<typeof MainToUiMessageSchema>;

export function parseUiToMainMessage(input: unknown): UiToMainMessage {
  return UiToMainMessageSchema.parse(input);
}

export function parseMainToUiMessage(input: unknown): MainToUiMessage {
  return MainToUiMessageSchema.parse(input);
}
