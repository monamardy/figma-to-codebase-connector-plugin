import type { CodeComponent, CodeDiagnostic, CodeStory } from "@fcc/contracts";
import { Registry } from "./registry.js";

export interface SourceFile {
  /** Path relative to the repository or project root, using "/" separators. */
  path: string;
  content: string;
}

/** What the core hands to every adapter. Built once per analysis run. */
export interface ProjectSnapshot {
  files: SourceFile[];
  packageJson?: Record<string, unknown>;
}

export interface FrameworkDetection {
  adapterId: string;
  matched: boolean;
  /** 0 to 1. Used to pick the best adapter when several match. */
  confidence: number;
  version?: string;
  reason: string;
}

/** What a framework adapter returns. Everything here is framework-neutral data. */
export interface FrameworkExtraction {
  components: CodeComponent[];
  stories: CodeStory[];
  diagnostics: CodeDiagnostic[];
}

/**
 * A framework adapter teaches the core one component architecture
 * (React, Vue, Angular, ...). The core never contains framework-specific code.
 */
export interface FrameworkAdapter {
  readonly id: string;
  readonly displayName: string;
  detect(project: ProjectSnapshot): FrameworkDetection;
  extract(project: ProjectSnapshot): Promise<FrameworkExtraction>;
}

export class AdapterRegistry extends Registry<FrameworkAdapter> {
  /** Returns the matched adapter with the highest confidence, or null if none matched. */
  detect(project: ProjectSnapshot): FrameworkDetection | null {
    let best: FrameworkDetection | null = null;
    for (const adapter of this.list()) {
      const result = adapter.detect(project);
      if (result.matched && (best === null || result.confidence > best.confidence)) {
        best = result;
      }
    }
    return best;
  }
}
