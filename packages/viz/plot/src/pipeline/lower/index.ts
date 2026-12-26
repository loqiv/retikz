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
export type { ChannelDeliveryEntry, MarkChannelDeliveries, MarkDeliveryInput } from './mark';
export { bindMarkChannelDeliveries, buildCellGeometryNode, compiledPathCurveToSteps, lowerCompiledMark } from './mark';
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
  PlotLocationCollector,
  PlotLoweredFacts,
  RenderedDatumFact,
  RenderedPathScopeFact,
  SeriesFallbackScopeFact,
} from './types';
export { createPlotLocationCollector, EMPTY_LOWERED_FACTS } from './types';
