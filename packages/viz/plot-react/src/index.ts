export { buildPlotIR, buildPlotAuthoring, buildPlotExtensionAuthoring } from './adapter';
export type {
  DatumLabelProps,
  IntervalMarkProps,
  LinkMarkProps,
  PathMarkProps,
  PlotAxisProps,
  PlotFacetProps,
  PlotLegendProps,
  PlotLinkStepProps,
  PlotScaffoldProps,
  PlotScaleProps,
  PlotTrackProps,
  PlotTransformProps,
  PointMarkProps,
} from './components';
export {
  IntervalMark,
  LinkMark,
  PathMark,
  PlotAxis,
  PlotFacet,
  PlotLegend,
  PlotLinkStep,
  PlotScaffold,
  PlotScale,
  PlotTrack,
  PlotTransform,
  PointMark,
} from './components';
export * from './error';
export type { PlotDslProps, PlotIRProps, PlotLineageProps, PlotProps } from './Plot';
export { Plot } from './Plot';
export type { PlotAuthoringResolution, PlotAuthoringResolveOptions } from './plot-runtime';
export { resolvePlotAuthoring, compilePlotLineageFromProps } from './plot-runtime';
export type { PlotThemeProviderProps } from './PlotThemeProvider';
export { PlotThemeProvider } from './PlotThemeProvider';
export { usePlotThemeDefinitions } from './theme-context';
