export type {
  FigmaReader,
  RawPage,
  RawComponent,
  RawComponentSet,
  RawVariable,
} from "./reader.js";
export { scanFigmaFile, resolveScanPages, isDividerPage } from "./engine.js";
export type { ScanOptions } from "./engine.js";
