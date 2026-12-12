import { useState } from "react";
import type { CodeIndex, Match } from "@fcc/contracts";
import type { ReviewDecision } from "@fcc/matching";

const SIGNAL_LABEL: Record<string, string> = {
  name: "Name",
  property: "Properties",
  variant: "Variants",
};

export type TierFilter = "all" | "unreviewed" | "confirmed" | "rejected" | "overridden";

export function Mapping(props: {
  matches: Match[];
  figmaNames: Map<string, string>;
  code?: CodeIndex;
  filter: TierFilter;
  onFilter: (f: TierFilter) => void;
  onDecide: (figmaId: string, decision: ReviewDecision) => void;
}) {
  const { matches, figmaNames, code, filter, onFilter, onDecide } = props;
  const [changing, setChanging] = useState<string | undefined>();

  if (matches.length === 0) {
    return <section className="panel"><p className="muted">No matches yet. Scan Figma and load a code index.</p></section>;
  }

  const shown = matches.filter((m) => filter === "all" || m.status === filter);
  const codeName = (id: string) => code?.components.find((c) => c.id === id)?.name ?? id;
  const codeOptions = [...(code?.components ?? [])].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section className="panel">
      <div className="row">
        <h2>Component Mapping</h2>
        <select value={filter} onChange={(e) => onFilter(e.target.value as TierFilter)}>
          <option value="all">All</option>
          <option value="unreviewed">Unreviewed</option>
          <option value="confirmed">Confirmed</option>
          <option value="rejected">Rejected</option>
          <option value="overridden">Overridden</option>
        </select>
      </div>
      <p className="legend">
        <b>likely</b>: strong match, at least two kinds of evidence agree.
        <b> suggested</b>: probable match, check it.
        <b> uncertain</b>: weak evidence, only a guess until you review it.
      </p>
      {shown.map((m) => (
        <article key={m.figmaId} className={`match ${m.status}`}>
          <header>
            <strong>{figmaNames.get(m.figmaId) ?? m.figmaId}</strong>
            <span className="arrow">→</span>
            <strong>{codeName(m.codeId)}</strong>
            <span className={`tier ${m.tier}`}>{m.tier}</span>
            <span className="score">{Math.round(m.score * 100)}%</span>
            <span className="status">{m.status}</span>
          </header>
          <ul className="evidence">
            {m.evidence.map((e, i) => <li key={i}><b>{SIGNAL_LABEL[e.signal] ?? e.signal}:</b> {e.detail}</li>)}
            {m.missing.map((x, i) => <li key={`m${i}`} className="missing">{x}</li>)}
          </ul>
          <div className="actions">
            <button onClick={() => onDecide(m.figmaId, { kind: "confirm" })} disabled={m.status === "confirmed"}>Confirm</button>
            <button onClick={() => onDecide(m.figmaId, { kind: "reject" })} disabled={m.status === "rejected"}>Reject</button>
            <button onClick={() => setChanging(changing === m.figmaId ? undefined : m.figmaId)}>Change code</button>
            <button onClick={() => onDecide(m.figmaId, { kind: "reset" })} disabled={m.status === "unreviewed"}>Reset</button>
          </div>
          {changing === m.figmaId && (
            <select
              className="change"
              defaultValue=""
              onChange={(e) => {
                if (e.target.value) onDecide(m.figmaId, { kind: "override", codeId: e.target.value });
                setChanging(undefined);
              }}
            >
              <option value="">Pick a code component…</option>
              {codeOptions.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.filePath})</option>)}
            </select>
          )}
        </article>
      ))}
    </section>
  );
}
