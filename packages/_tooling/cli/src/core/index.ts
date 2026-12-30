export { isRetikzCliError, RetikzCliError, RetikzCliErrorCode } from './error.js';
export type { CliDiagnostic, RetikzCliErrorDetails, RetikzCliErrorOptions } from './error.js';
export { describeSchema } from './registry.js';
export type {
  SchemaBatchDetailResult,
  SchemaBatchEntry,
  SchemaCatalogEntry,
  SchemaCatalogResult,
  SchemaDescriptionResult,
  SchemaDetailResult,
  SchemaPackageSummary,
  SchemaPackagesResult,
  SchemaPathsDetailResult,
} from './registry.js';
export { prepareDiagram } from './prepare.js';
export type { PrepareDiagramOptions, PreparedDiagram } from './prepare.js';
export { renderPng } from './render-png.js';
export type { PngOptions, RenderedPng } from './render-png.js';
export { renderPrepared, renderSvg } from './render.js';
export type { RenderedSvg } from './render.js';
export type { TextMeasurerKind } from './text-measure.js';
