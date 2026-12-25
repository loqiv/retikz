export type { CoordinateAxisEmitOptions } from './axis';
export { buildGuideScopeProps, emitCoordinateAxisLayers } from './axis';
export type { CoordinateGridEmitContext, CoordinateGridEmitOptions } from './grid';
export { emitCoordinateGridLayers } from './grid';
export type { LegendLayerScopeOptions, LegendOverlaySymbol } from './legend';
export {
  buildLegendGlyph,
  buildLegendLayerScope,
  buildLegendOverlaySample,
  buildLegendRampSample,
  buildLegendTextNode,
  emitCompiledLegendScope,
} from './legend';
export { buildGuideTextSourceProps } from './text';
