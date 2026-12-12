import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  CodeIndexSchema,
  parseMainToUiMessage,
  type CodeIndex,
  type FigmaIndex,
  type Match,
  type ScanScope,
  type UiToMainMessage,
} from "@fcc/contracts";
import {
  applyReview,
  buildExport,
  decisionsToSave,
  matchIndexes,
  matchTokens,
  restoreDecisions,
  summarizeReview,
  type ReviewDecision,
} from "@fcc/matching";
import { GitHubPanel } from "./GitHubPanel.js";
import { Mapping, type TierFilter } from "./Mapping.js";
import { Overview } from "./Overview.js";
import { Tokens } from "./Tokens.js";
import { send } from "./send.js";

type Tab = "overview" | "mapping" | "tokens";

/** Decisions are kept per Figma file and per code source, so they never mix between systems. */
function decisionsKey(figma: FigmaIndex, code: CodeIndex): string {
  return `decisions:${figma.fileName}:${code.location}:${code.ref}`;
}

export function App() {
  const [tab, setTab] = useState<Tab>("overview");
  const [scope, setScope] = useState<ScanScope>("current-page");
  const [scanning, setScanning] = useState(false);
  const [figma, setFigma] = useState<FigmaIndex | undefined>();
  const [code, setCode] = useState<CodeIndex | undefined>();
  const [matches, setMatches] = useState<Match[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);
  const [filter, setFilter] = useState<TierFilter>("all");
  const [ready, setReady] = useState(false); // true once saved decisions are loaded for the current key
  const [exported, setExported] = useState<string | undefined>();
  const [status, setStatus] = useState<{ text: string; kind: "" | "error" | "success" }>({ text: "Scan the Figma file and load a code index to start.", kind: "" });

  const keyRef = useRef<string | undefined>(undefined);
  const suggestedRef = useRef<Map<string, string>>(new Map());

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const raw = (event.data as { pluginMessage?: unknown } | undefined)?.pluginMessage;
      if (raw === undefined) return;
      let message;
      try {
        message = parseMainToUiMessage(raw);
      } catch {
        setScanning(false);
        setStatus({ text: "Received an unexpected message from the plugin.", kind: "error" });
        return;
      }
      if (message.type === "storage/loaded") {
        if (message.key !== keyRef.current) return;
        let saved: unknown = null;
        try {
          saved = message.value === null ? null : JSON.parse(message.value);
        } catch {
          saved = null;
        }
        if (saved !== null) {
          setMatches((prev) => {
            const result = restoreDecisions(prev, saved);
            if (result.restored > 0 || result.skipped > 0) {
              setStatus({
                text: `Restored ${result.restored} saved decision(s).${result.skipped > 0 ? ` ${result.skipped} no longer apply (the matcher now picks something else).` : ""}`,
                kind: result.skipped > 0 ? "error" : "success",
              });
            }
            return result.matches;
          });
        }
        setReady(true);
        return;
      }
      setScanning(false);
      if (message.type === "figma/error") {
        setStatus({ text: message.message, kind: "error" });
        return;
      }
      const warnings = message.warnings ?? [];
      const timing = message.durationMs === undefined ? "" : ` in ${(message.durationMs / 1000).toFixed(2)}s`;
      const skipped = warnings.length === 0 ? "" : ` Skipped ${warnings.length} unreadable node(s).`;
      setFigma(message.index);
      setStatus({
        text: `Scanned ${message.index.pagesScanned.length} page(s)${timing}: ${message.index.componentSets.length} component set(s), ${message.index.components.length} component(s), ${message.index.variables.length} variable(s).${skipped}`,
        kind: warnings.length === 0 ? "success" : "error",
      });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  // Matching runs whenever both sides are present, then saved decisions for this pair are requested.
  useEffect(() => {
    if (!figma || !code) return;
    const result = matchIndexes(figma, code);
    suggestedRef.current = new Map(result.matches.map((m) => [m.figmaId, m.codeId]));
    setMatches(result.matches);
    setUnmatched(result.unmatchedFigmaIds);
    const key = decisionsKey(figma, code);
    keyRef.current = key;
    setReady(false);
    send({ type: "storage/load", key });
  }, [figma, code]);

  // Save after every change, but only once the saved state for this pair has been loaded.
  useEffect(() => {
    const key = keyRef.current;
    if (!ready || !key) return;
    const saved = decisionsToSave(matches, suggestedRef.current);
    send({ type: "storage/save", key, value: JSON.stringify(saved) });
  }, [matches, ready]);

  const tokens = useMemo(() => (figma && code ? matchTokens(figma, code) : undefined), [figma, code]);
  const summary = useMemo(() => summarizeReview(matches, unmatched), [matches, unmatched]);

  const figmaNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const set of figma?.componentSets ?? []) names.set(set.id, set.name);
    for (const c of figma?.components ?? []) names.set(c.id, c.name);
    return names;
  }, [figma]);

  function onScan(): void {
    setScanning(true);
    setStatus({ text: "Scanning…", kind: "" });
    send({ type: "figma/scan", scope });
  }

  async function onLoadCode(event: ChangeEvent<HTMLInputElement>): Promise<void> {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const parsed = CodeIndexSchema.safeParse(JSON.parse(await file.text()));
      if (!parsed.success) {
        setStatus({ text: `"${file.name}" is not a valid code index.`, kind: "error" });
        return;
      }
      setCode(parsed.data);
      setStatus({
        text: `Loaded ${parsed.data.components.length} code component(s) and ${parsed.data.tokens.length} token(s) from ${file.name}.`,
        kind: "success",
      });
    } catch {
      setStatus({ text: `Could not read "${file.name}" as JSON.`, kind: "error" });
    }
  }

  /** Downloads the raw Figma scan (names and structure only, no token or code) for offline checks. */
  function onExportScan(): void {
    if (!figma) return;
    const json = JSON.stringify(figma, null, 2);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "figma-scan.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus({ text: `Downloaded the Figma scan (${figma.components.length} component(s)).`, kind: "success" });
  }

  function decide(figmaId: string, decision: ReviewDecision): void {
    setMatches((prev) => prev.map((m) => (m.figmaId === figmaId ? applyReview(m, decision) : m)));
  }

  function onExport(): void {
    if (!figma || !code) return;
    const codeNames = new Map(code.components.map((c) => [c.id, c.name]));
    const data = buildExport({
      figmaFile: figma.fileName,
      codeSource: { location: code.location, ref: code.ref },
      matches,
      figmaName: (id) => figmaNames.get(id) ?? id,
      codeName: (id) => codeNames.get(id) ?? id,
      now: new Date(),
    });
    const json = JSON.stringify(data, null, 2);
    setExported(json);
    const url = URL.createObjectURL(new Blob([json], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "codebase-connector-mappings.json";
    link.click();
    URL.revokeObjectURL(url);
    setStatus({ text: `Exported ${data.mappings.length} reviewed mapping(s). The JSON is also shown below.`, kind: "success" });
  }

  return (
    <div className="app">
      <nav className="tabs">
        {(["overview", "mapping", "tokens"] as const).map((t) => (
          <button key={t} className={tab === t ? "tab active" : "tab"} onClick={() => setTab(t)}>
            {t === "overview" ? "Overview" : t === "mapping" ? "Component Mapping" : "Design Tokens"}
          </button>
        ))}
      </nav>

      <section className="toolbar">
        <label>
          Scan scope
          <select value={scope} onChange={(e) => setScope(e.target.value as ScanScope)}>
            <option value="current-page">Current page</option>
            <option value="all-pages">Whole file (loads all pages)</option>
          </select>
        </label>
        <button onClick={onScan} disabled={scanning}>Scan Figma file</button>
        <button onClick={onExportScan} disabled={!figma}>Export scan (JSON)</button>
        <label className="file">
          Code index (JSON)
          <input type="file" accept="application/json,.json" onChange={onLoadCode} />
        </label>
        <button onClick={onExport} disabled={!figma || !code || matches.length === 0}>Export decisions</button>
        <button className="close" onClick={() => send({ type: "ui/close" })}>Close</button>
      </section>

      <div className={`status ${status.kind}`}>{status.text}</div>

      <GitHubPanel onCode={setCode} onStatus={setStatus} />

      {tab === "overview" && <Overview figma={figma} code={code} summary={summary} />}
      {tab === "mapping" && (
        <Mapping
          matches={matches}
          figmaNames={figmaNames}
          code={code}
          filter={filter}
          onFilter={setFilter}
          onDecide={decide}
        />
      )}
      {tab === "tokens" && <Tokens result={tokens} figma={figma} />}

      {exported && (
        <details className="export" open>
          <summary>Exported JSON</summary>
          <pre>{exported}</pre>
        </details>
      )}
    </div>
  );
}
