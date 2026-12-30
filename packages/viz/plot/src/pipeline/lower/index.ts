export type { AnchorOwner, AnchorRegistry, MarkAnchorIdentity, MarkTargetResolution } from './anchors';
export { createAnchorRegistry, createMarkTargetRegistry } from './anchors';
export { createPlotCompositeDefinitions } from './composite';
export type { CoordinateAxisEmitOptions, CoordinateGridEmitContext, CoordinateGridEmitOptions } from './guide';
export {
  buildGuideScopeProps,
  buildGuideTextSourceProps,
  emitCompiledLegendScope,
  emitCoordinateAxisLayers,
  emitCoordinateGridLayers,
} from './guide';
export type { LowerPlotToCoreOptions } from './lower';
export { lowerPlotCandidate, lowerPlotToCore } from './lower';
export type {
  AnyMarkLowerDefinition,
  MarkLowerCompiledInputByType,
  MarkLowerContext,
  MarkLowerDatumPatchContext,
  MarkLowerDefinition,
  MarkLowerEmittedEntry,
  MarkLowerEmittedGroup,
  MarkLowerEmittedLabel,
  MarkLowerNodePatchContext,
  MarkLowerOutput,
  MarkLowerPathPatchContext,
  MarkLowerPathSegmentPatchContext,
  PatchMarkLowerDefinition,
  ReplaceMarkLowerDefinition,
} from './mark';
export {
  BUILTIN_MARK_LOWERS,
  buildCellGeometryNode,
  buildMarkLowerRegistry,
  compiledPathCurveToSteps,
  defineMarkLower,
  lowerCompiledMark,
} from './mark';
export type { PathCommandsToStepsOptions } from './path-commands';
export { appendReturnPathSteps, pathCommandsToSteps } from './path-commands';
export type { PlotProviderParams } from './provider';
export { createPlotProvider, createPlotProviderContribution, plotProviderKey } from './provider';
export type { PlotCompileEnvironment, PlotStandaloneOptions } from './standalone';
export { lowerStandalonePlot } from './standalone';
export type {
  CompiledIntervalSeriesScopeFact,
  CoreMarkLoweringContext,
  LoweredPlotCandidate,
  PathSeriesEndpointFact,
  PlotDefinitions,
  PlotLayoutOptions,
  PlotLocationCollector,
  PlotLoweredFacts,
  PlotsLoweringOptions,
  RenderedDatumFact,
  RenderedPathScopeFact,
  SeriesFallbackScopeFact,
} from './types';
export { createPlotLocationCollector, EMPTY_LOWERED_FACTS } from './types';
