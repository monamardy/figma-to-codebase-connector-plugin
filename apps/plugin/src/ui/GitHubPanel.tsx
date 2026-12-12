import { useEffect, useState } from "react";
import type { CodeIndex } from "@fcc/contracts";
import { buildCodeIndex } from "@fcc/code-analysis";
import { AdapterRegistry, analyzeCodebase, Secret, type FileFilter } from "@fcc/core";
import { GitHubError, GitHubPatConnector, parseLocation } from "@fcc/connector-github";
import { reactAdapter } from "@fcc/framework-react";
import { send } from "./send.js";

/** Key under which the token is kept in the plugin storage of this user (never in the Figma file). */
export const TOKEN_KEY = "github:token";

/** Which files to read. Generic code extensions; the React adapter decides what they mean. */
export const CODE_FILTER: FileFilter = {
  include: ["**/package.json", "**/*.ts", "**/*.tsx", "**/*.js", "**/*.jsx", "**/*.css", "**/*.scss"],
  exclude: ["**/node_modules/**", "**/dist/**", "**/build/**", "**/*.d.ts", "**/*.test.*", "**/*.spec.*"],
  maxFileBytes: 300_000,
};

const ADAPTERS = new AdapterRegistry().register(reactAdapter);

type Kind = "" | "error" | "success";

interface Props {
  onCode: (index: CodeIndex) => void;
  onStatus: (status: { text: string; kind: Kind }) => void;
}

/**
 * Connects to a GitHub repository with a read-only token, lets the user pick a branch,
 * and loads the code index from it. The token is used only for these requests; it is not
 * shown after it is entered, and it is stored in plugin storage only if the user asks.
 */
export function GitHubPanel({ onCode, onStatus }: Props) {
  const [token, setToken] = useState("");
  const [remember, setRemember] = useState(false);
  const [repo, setRepo] = useState("");
  const [branches, setBranches] = useState<string[]>([]);
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; kind: Kind }>({ text: "", kind: "" });

  // Load a remembered token, if any.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      const raw = (event.data as { pluginMessage?: unknown } | undefined)?.pluginMessage as
        | { type?: unknown; key?: unknown; value?: unknown }
        | undefined;
      if (raw?.type !== "storage/loaded" || raw.key !== TOKEN_KEY) return;
      if (typeof raw.value === "string" && raw.value.length > 0) {
        setToken(raw.value);
        setRemember(true);
      }
    };
    window.addEventListener("message", onMessage);
    send({ type: "storage/load", key: TOKEN_KEY });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  function fail(text: string): void {
    setNote({ text, kind: "error" });
  }

  function makeConnector(): GitHubPatConnector | undefined {
    if (token.trim().length === 0) {
      fail("Paste a read-only GitHub token first.");
      return undefined;
    }
    return new GitHubPatConnector(new Secret(token.trim()));
  }

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      // Connector errors are written to be safe to show. Anything else gets a generic message.
      const known = error instanceof GitHubError;
      fail(known ? error.message : "Something went wrong while reading from GitHub.");
    } finally {
      setBusy(false);
    }
  }

  function onCheck(): Promise<void> {
    return run(async () => {
      const connector = makeConnector();
      if (!connector) return;
      const result = await connector.check(repo);
      if (!result.ok) {
        fail(result.message);
        return;
      }
      if (remember) send({ type: "storage/save", key: TOKEN_KEY, value: token.trim() });
      setNote({ text: result.message, kind: "success" });
    });
  }

  function onBranches(): Promise<void> {
    return run(async () => {
      const connector = makeConnector();
      if (!connector) return;
      const names = await connector.listBranches(repo);
      setBranches(names);
      setBranch(names.includes("main") ? "main" : (names[0] ?? ""));
      setNote({ text: `Found ${names.length} branch(es).`, kind: "success" });
    });
  }

  function onLoadCode(): Promise<void> {
    return run(async () => {
      const connector = makeConnector();
      if (!connector || !branch) {
        if (connector) fail("Load the branches first and pick one.");
        return;
      }
      const { owner, repo: name } = parseLocation(repo);
      const location = `${owner}/${name}`;
      setNote({ text: "Reading files from GitHub…", kind: "" });
      const result = await analyzeCodebase({
        connector,
        ref: { location, ref: branch },
        filter: CODE_FILTER,
        adapters: ADAPTERS,
      });
      const index = buildCodeIndex(result, { connectorId: "github", location, ref: branch });
      onCode(index);
      const text = `Loaded ${index.components.length} component(s) and ${index.tokens.length} token(s) from ${location}@${branch} (${index.filesScanned} file(s) read).`;
      setNote({ text, kind: "success" });
      onStatus({ text, kind: "success" });
    });
  }

  function onForget(): void {
    setToken("");
    setRemember(false);
    send({ type: "storage/save", key: TOKEN_KEY, value: "" });
    setNote({ text: "The saved token was removed from this plugin.", kind: "success" });
  }

  return (
    <details className="github" open>
      <summary>GitHub repository (read-only)</summary>
      <div className="github-body">
        <label>
          Token (fine-grained, read-only)
          <input
            type="password"
            autoComplete="off"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            placeholder="github_pat_…"
          />
        </label>
        <label className="remember">
          <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
          Remember on this computer (plugin storage only)
        </label>
        <label>
          Repository (owner/repo)
          <input value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/repo" />
        </label>
        <div className="github-actions">
          <button onClick={onCheck} disabled={busy}>Check connection</button>
          <button onClick={onBranches} disabled={busy || repo.trim() === ""}>Load branches</button>
          {branches.length > 0 && (
            <label>
              Branch
              <select value={branch} onChange={(e) => setBranch(e.target.value)}>
                {branches.map((b) => (
                  <option key={b} value={b}>{b}</option>
                ))}
              </select>
            </label>
          )}
          <button onClick={onLoadCode} disabled={busy || !branch}>Load code from GitHub</button>
          <button onClick={onForget} disabled={busy}>Forget saved token</button>
        </div>
        {note.text && <div className={`status ${note.kind}`}>{note.text}</div>}
      </div>
    </details>
  );
}
