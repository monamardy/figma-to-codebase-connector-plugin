import { parseUiToMainMessage, type MainToUiMessage } from "@fcc/contracts";
import { scanFigmaFile } from "@fcc/figma-extract";
import { createPluginFigmaReader, takeScanWarnings } from "./figma-reader.js";

// __html__ is injected at build time by build.mjs (the bundled UI).
figma.showUI(__html__, { width: 480, height: 620, title: "Codebase Connector" });

function post(message: MainToUiMessage): void {
  figma.ui.postMessage(message);
}

figma.ui.onmessage = async (raw: unknown) => {
  let message;
  try {
    message = parseUiToMainMessage(raw);
  } catch {
    post({ type: "figma/error", message: "Unrecognised message from the plugin UI" });
    return;
  }

  if (message.type === "ui/close") {
    figma.closePlugin();
    return;
  }

  if (message.type === "storage/save") {
    await figma.clientStorage.setAsync(message.key, message.value);
    return;
  }

  if (message.type === "storage/load") {
    const value = await figma.clientStorage.getAsync(message.key);
    post({ type: "storage/loaded", key: message.key, value: typeof value === "string" ? value : null });
    return;
  }

  try {
    takeScanWarnings(); // discard anything left from an earlier scan
    const startedAt = Date.now();
    const index = await scanFigmaFile(createPluginFigmaReader(), { scope: message.scope });
    const warnings = takeScanWarnings();
    post({ type: "figma/scan-complete", index, durationMs: Date.now() - startedAt, warnings });
  } catch (error) {
    post({
      type: "figma/error",
      message: error instanceof Error ? error.message : "Scan failed",
    });
  }
};
