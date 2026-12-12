export { Registry } from "./registry.js";
export { AdapterRegistry } from "./adapters.js";
export type {
  SourceFile,
  ProjectSnapshot,
  FrameworkDetection,
  FrameworkAdapter,
  FrameworkExtraction,
} from "./adapters.js";
export { ConnectorRegistry } from "./connector.js";
export type {
  SourceRef,
  FileFilter,
  ConnectionCheck,
  CodeSourceConnector,
} from "./connector.js";
export { Secret, redact } from "./secret.js";
export { loadProjectSnapshot, analyzeCodebase, analyzeSnapshot } from "./pipeline.js";
export type { AnalysisResult } from "./pipeline.js";
