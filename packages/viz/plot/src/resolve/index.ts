export type { PlotFacetCompositionResolveContext } from './composition';
export { resolvePlotFacetComposition } from './composition';
export { assertMarkEncodingFieldsAvailable, assertSourceEncodingFieldsAvailable } from './field-availability';
export * from './guide';
export * from './legend';
export * from './position-adjustment';
export { isSingleMark, resolveMarkInstances, resolveMarkTargets } from './mark';
export { orientNumericRange, resolvePositionScaleContinuity, resolvePositionScalePolicy } from './scale';
export { mergePlotDefaults, resolvePlotTheme } from './theme';
