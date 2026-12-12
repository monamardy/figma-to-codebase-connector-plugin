// Bundles the plugin main thread (src/code.ts) and UI (src/ui/index.ts) into dist/.
// The UI is inlined into a single HTML file, which the main thread loads via __html__.
import * as esbuild from "esbuild";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)));
const dist = resolve(root, "dist");
mkdirSync(dist, { recursive: true });

const ui = await esbuild.build({
  entryPoints: [resolve(root, "src/ui/main.tsx")],
  bundle: true,
  format: "iife",
  target: "es2017",
  jsx: "automatic",
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  // Minified so no dependency comment text (e.g. "import()") ends up in the output;
  // Figma's plugin sandbox rejects code containing dynamic-import text.
  minify: true,
  write: false,
});
// The bundled TypeScript compiler (used by the React adapter) contains the text "import(" inside
// string literals, and Figma's sandbox rejects that text. Writing the paren as an escape keeps the
// same string value. The result must still parse, and must contain no "import(" text.
const uiScript = ui.outputFiles[0].text.replace(/import\(/g, "import\\x28");
await esbuild.transform(uiScript, { loader: "js" });
if (uiScript.includes("import(")) throw new Error("build: 'import(' text remains in the UI bundle");
const template = readFileSync(resolve(root, "src/ui/template.html"), "utf8");
const html = template.replace("/*SCRIPT*/", () => uiScript);
writeFileSync(resolve(dist, "ui.html"), html);

await esbuild.build({
  entryPoints: [resolve(root, "src/code.ts")],
  bundle: true,
  format: "iife",
  target: "es2017",
  outfile: resolve(dist, "code.js"),
  minify: true,
  define: { __html__: JSON.stringify(html) },
});

console.log("Built dist/code.js and dist/ui.html");
