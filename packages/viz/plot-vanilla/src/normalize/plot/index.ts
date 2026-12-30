export type { PlotExtensionAuthoringResolution } from './build-plot-spec';
export { normalizePlotAuthoring, normalizePlotExtensionDeclarations } from './build-plot-spec';
export type {
  InputPlotCoordinate,
  LabelResolverByMarkId,
  MarkTransformShortcutContext,
  MarkTransformShortcutDefinition,
  PlotAuthoringBindings,
  PlotAuthoringContext,
  PlotAuthoringDeclaration,
  PlotAuthoringDeclarations,
  PlotAuthoringRuntimeSource,
  PlotBuildOptions,
  PlotDeclarationCollection,
  PlotDeclarationKind,
  PlotDeclarationScopeContext,
  PlotDeclarationSource,
  PlotMemberFragment,
  PlotView,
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
