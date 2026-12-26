export type {
  CompiledFacetHeader,
  CompiledFacetMarkEntry,
  CompiledFacetPanel,
  CompiledFacetPlan,
  FacetCompileInput,
  FacetCompileRuntime,
} from './facet';
export { compileFacetPlot } from './facet';
export type { CompiledScopedFrame, ScopedFramesCompileContext, ScopedFramesCompileResult } from './frame';
export { compileScopedFrames } from './frame';
export type { ScopedPlacementRanges } from './view';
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
