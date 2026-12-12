import type { UiToMainMessage } from "@fcc/contracts";

/** Sends a message from the UI iframe to the plugin main thread. */
export function send(message: UiToMainMessage): void {
  parent.postMessage({ pluginMessage: message }, "*");
}
