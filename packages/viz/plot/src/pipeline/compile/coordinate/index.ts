export type {
  CompiledFacetHeader,
  CompiledFacetMarkEntry,
  CompiledFacetPanel,
  CompiledFacetPlan,
  FacetCompileOptions,
  FacetCompileResult,
} from './facet';
export { compileFacetPlot } from './facet';
export type { CompiledScopedFrame, ScopedFramesCompileResult } from './frame';
export { compileScopedFrames } from './frame';
export type { MarkPlacementRangeContext, ScopedPlacementRanges } from './view';
export {
  arePlacementRangesEqual,
  assertSelectedGridHasTargets,
  calculateLogicalRoleRanges,
  collectDispatchedGridGuides,
  collectMarkPlacementRangesInto,
  extractFrameRoleRanges,
  hasPlotArea,
  intersectContainmentRanges,
  isBoundRoleReversed,
  isCoordinateRoleReversed,
  plotAreaGeometryOf,
  withAxisGapPreservingExplicitGrid,
} from './view';
