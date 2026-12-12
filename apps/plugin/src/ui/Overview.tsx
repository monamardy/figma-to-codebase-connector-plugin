import type { CodeIndex, FigmaIndex } from "@fcc/contracts";
import type { ReviewSummary } from "@fcc/matching";

export function Overview(props: { figma?: FigmaIndex; code?: CodeIndex; summary: ReviewSummary }) {
  const { figma, code, summary } = props;
  return (
    <section className="panel">
      <h2>Overview</h2>
      <table className="facts">
        <tbody>
          <tr><th>Figma file</th><td>{figma ? `${figma.fileName} (${figma.pagesScanned.length} page(s))` : "not scanned"}</td></tr>
          <tr><th>Code</th><td>{code ? `${code.framework.name}, ${code.components.length} component(s), ${code.tokens.length} token(s)` : "no code index loaded"}</td></tr>
        </tbody>
      </table>
      <h3>Matching</h3>
      <div className="counts">
        <Count label="Figma targets" value={summary.figmaTargets} />
        <Count label="Matched" value={summary.matched} />
        <Count label="Likely" value={summary.likely} />
        <Count label="Suggested" value={summary.suggested} />
        <Count label="Uncertain" value={summary.uncertain} />
        <Count label="No candidate" value={summary.unmatched} />
      </div>
      <h3>Your decisions</h3>
      <div className="counts">
        <Count label="Unreviewed" value={summary.unreviewed} />
        <Count label="Confirmed" value={summary.confirmed} />
        <Count label="Rejected" value={summary.rejected} />
        <Count label="Overridden" value={summary.overridden} />
      </div>
      <p className="muted">Coming next: GitHub source (M5). For now, load a code index JSON produced by the analysis.</p>
    </section>
  );
}

function Count(props: { label: string; value: number }) {
  return (
    <div className="count">
      <div className="value">{props.value}</div>
      <div className="label">{props.label}</div>
    </div>
  );
}
