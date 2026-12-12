import type { FigmaIndex } from "@fcc/contracts";
import type { TokenResult } from "@fcc/matching";

export function Tokens(props: { result?: TokenResult; figma?: FigmaIndex }) {
  const r = props.result;
  const variableName = (id: string) => props.figma?.variables.find((v) => v.id === id)?.name ?? id;
  if (!r) return <section className="panel"><p className="muted">Scan Figma and load a code index to compare tokens.</p></section>;
  return (
    <section className="panel">
      <h2>Design Tokens</h2>
      <h3>Matched ({r.matches.length})</h3>
      <ul>
        {r.matches.map((m) => (
          <li key={m.figmaVariableId}>{m.figmaName} → {m.codeToken}</li>
        ))}
      </ul>
      <h3>Figma variables with no code token ({r.unmatchedFigmaVariables.length})</h3>
      <ul>
        {r.unmatchedFigmaVariables.map((id) => <li key={id}>{variableName(id)}</li>)}
      </ul>
      <h3>Code tokens with no Figma variable ({r.unmatchedCodeTokens.length})</h3>
      <ul>
        {r.unmatchedCodeTokens.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </section>
  );
}
