import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { GitHubPanel } from "../src/ui/GitHubPanel.js";

describe("GitHubPanel screen", () => {
  it("shows the token field as a password and the read-only actions", () => {
    const html = renderToStaticMarkup(<GitHubPanel onCode={() => {}} onStatus={() => {}} />);
    expect(html).toContain('type="password"');
    expect(html).toContain("Check connection");
    expect(html).toContain("Load code from GitHub");
    expect(html).toContain("Remember on this computer");
    expect(html).not.toMatch(/github_pat_[A-Za-z0-9_]{10,}/);
  });
});
