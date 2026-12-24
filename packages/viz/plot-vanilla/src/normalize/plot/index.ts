export type { PlotExtensionAuthoringResolution } from './build-plot-spec';
export { normalizePlotAuthoring, normalizePlotExtensionDeclarations } from './build-plot-spec';
export type {
  PlotBuildOptions,
  PlotDeclarationScopeContext,
  InputPlotCoordinate,
  MarkTransformShortcutContext,
  MarkTransformShortcutDefinition,
  PlotAuthoringContext,
  PlotAuthoringDeclaration,
  PlotAuthoringDeclarations,
  PlotAuthoringRuntime,
  PlotAuthoringRuntimeSource,
  PlotView,
  PlotDeclarationCollection,
  PlotDeclarationKind,
  PlotDeclarationSource,
  PlotMemberFragment,
  LabelResolverByField,
  ScaffoldTrack,
} from './contracts';
export type {
  InputPlot,
  InputPlotFacet,
  InputPlotFacetDimension,
  InputPlotGuide,
  InputPlotMark,
  InputPlotScaffold,
} from './input';
export type { InputPlotAxis, InputPlotLegend } from './input-guides';
export type {
  InputPlotCoreNodeChannels,
  InputPlotCorePathChannels,
  InputPlotDatumLabel,
  InputPlotFieldName,
  InputPlotIntervalMark,
  InputPlotLinkMark,
  InputPlotLinkWay,
  InputPlotNodeLabel,
  InputPlotOpacity,
  InputPlotPathLabel,
  InputPlotPathMark,
  InputPlotPointMark,
} from './input-marks';
export type { InputPlotPositionScaleType, InputPlotScale, InputPlotScaleDimension } from './input-scales';
export * from './link';
export { normalizePlot, normalizePlotDeclarations } from './normalize';
