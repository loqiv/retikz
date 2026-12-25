export type {
  CompiledFacetHeader,
  CompiledFacetMarkEntry,
  CompiledFacetPanel,
  CompiledFacetPlan,
  FacetCompileInput,
} from './facet';
export { compileFacetPlot } from './facet';
export type { CompiledScopedFrame, ScopedFramesCompileContext, ScopedFramesCompileResult } from './frame';
export { compileScopedFrames } from './frame';
export type { ScopedPlacementRanges } from './view';
export {
  arePlacementRangesEqual,
  calculateLogicalRoleRanges,
  collectDispatchedGridGuides,
  collectMarkPlacementRangesInto,
  hasPlotArea,
  intersectContainmentRanges,
  isBoundRoleReversed,
  isCoordinateRoleReversed,
  plotAreaGeometryOf,
} from './view';
