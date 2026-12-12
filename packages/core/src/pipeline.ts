import type { AdapterRegistry, FrameworkDetection, FrameworkExtraction, ProjectSnapshot } from "./adapters.js";
import type { CodeSourceConnector, FileFilter, SourceRef } from "./connector.js";

/** Reads the files a connector lists for a ref into an in-memory snapshot. */
export async function loadProjectSnapshot(
  connector: CodeSourceConnector,
  ref: SourceRef,
  filter: FileFilter,
): Promise<ProjectSnapshot> {
  const paths = await connector.listFiles(ref, filter);
  const files = await Promise.all(
    paths.map(async (path) => ({ path, content: await connector.readFile(ref, path) })),
  );

  const packageFile = files.find((f) => f.path === "package.json");
  let packageJson: Record<string, unknown> | undefined;
  if (packageFile) {
    try {
      packageJson = JSON.parse(packageFile.content) as Record<string, unknown>;
    } catch {
      packageJson = undefined; // Invalid package.json is not fatal; adapters can still detect by files.
    }
  }

  return { files, packageJson };
}

export interface AnalysisResult {
  snapshot: ProjectSnapshot;
  detection: FrameworkDetection | null;
  extraction: FrameworkExtraction;
}

/**
 * The generic analysis flow: snapshot → detect framework → ask the matching adapter
 * for its extraction. Works the same for any connector and any registered adapter.
 */
export async function analyzeCodebase(options: {
  connector: CodeSourceConnector;
  ref: SourceRef;
  filter: FileFilter;
  adapters: AdapterRegistry;
}): Promise<AnalysisResult> {
  const snapshot = await loadProjectSnapshot(options.connector, options.ref, options.filter);
  return analyzeSnapshot(snapshot, options.adapters);
}

/** Same as analyzeCodebase, for a snapshot that is already in memory (fixtures, tests, uploads). */
export async function analyzeSnapshot(
  snapshot: ProjectSnapshot,
  adapters: AdapterRegistry,
): Promise<AnalysisResult> {
  const detection = adapters.detect(snapshot);
  if (!detection) {
    return {
      snapshot,
      detection: null,
      extraction: { components: [], stories: [], diagnostics: [] },
    };
  }
  const extraction = await adapters.get(detection.adapterId).extract(snapshot);
  return { snapshot, detection, extraction };
}
