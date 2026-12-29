export type {
  CompiledPlotPlan,
  CompiledRootMarkEntry,
  CompiledRootPlan,
  DeclaredCustomChannelSummary,
  DeclaredMarkSummary,
} from './compile';
export { compilePlotCandidate } from './compile';
export type {
  CompiledFacetHeader,
  CompiledFacetMarkEntry,
  CompiledFacetPanel,
  CompiledFacetPlan,
  CompiledScopedFrame,
} from './coordinate';
export { hasPlotArea, plotAreaGeometryOf } from './coordinate';
export { applyMarkTransforms, getPlotDataExecution, preparePlotRegistries, prepareRows } from './data';
export { assertPreparedPlotDataMatchesScopes, preparePlotDataScopes, preparePlotLineageData } from './data-scopes';
export type {
  CompiledLegend,
  CompiledLegendContent,
  CompiledLegendDirection,
  CompiledLegendItem,
  CompiledLegendSample,
} from './legend';
export { calculateLegendReserve, collectChannelDescriptors, compileLegends, reserveLegendBands } from './legend';
export type {
  CommandPathCurve,
  CompiledIntervalItem,
  CompiledIntervalMark,
  CompiledLinkCommandsItem,
  CompiledLinkEndpoint,
  CompiledLinkEndpointsItem,
  CompiledLinkMark,
  CompiledLinkStepsItem,
  CompiledMark,
  CompiledPathAnchorPoint,
  CompiledPathCurve,
  CompiledPathMark,
  CompiledPathSegment,
  CompiledPathSeriesGroup,
  CompiledPointItem,
  CompiledPointMark,
  MarkCompileContext,
  SmoothPathCurve,
} from './mark';
export {
  compileIntervalMark,
  compileLinkMark,
  compileMark,
  compilePathMark,
  compilePointMark,
  evaluateMarkPaint,
  expandStepVertices2D,
  formatUnsupportedMarkMessage,
  pointsToCompiledPathCurve,
} from './mark';
export { calculateMarkPlacementRangeOverrides, executeMarkPlacement } from './placement';
export { plotMarkTransformsOf, preparePlotData } from './preparation';
export type {
  PlotCompileDefinitions,
  PlotCompileLayoutOptions,
  PlotCompileOptions,
  PlotImplementations,
  PlotLayoutOverrides,
  PreparedPlotRegistries,
} from './types';
