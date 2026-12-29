export type {
  PlotCompileDefinitions,
  PlotCompileLayoutOptions,
  PlotCompileOptions,
  PlotImplementations,
  PlotLayoutOverrides,
} from './compile';
export { preparePlotData, preparePlotLineageData } from './compile';
export type { PlotLineageLowerOptions, PlotLineageLowerResult } from './lineage';
export { createPlotLineageLocator, lowerPlotWithLineage, readPreparedPlotLineage } from './lineage';
export { createPlotLocator } from './locator';
export type {
  AnyMarkLowerDefinition,
  MarkLowerCompiledInputByType,
  MarkLowerContext,
  MarkLowerDatumPatchContext,
  MarkLowerDefinition,
  MarkLowerEmittedEntry,
  MarkLowerEmittedGroup,
  MarkLowerEmittedLabel,
  MarkLowerNodePatchContext,
  MarkLowerOutput,
  MarkLowerPathPatchContext,
  MarkLowerPathSegmentPatchContext,
  PatchMarkLowerDefinition,
  PlotCompileEnvironment,
  PlotDefinitions,
  PlotProviderParams,
  PlotStandaloneOptions,
  PlotsLoweringOptions,
  ReplaceMarkLowerDefinition,
} from './lower';
export {
  BUILTIN_MARK_LOWERS,
  buildMarkLowerRegistry,
  createPlotCompositeDefinitions,
  createPlotProvider,
  createPlotProviderContribution,
  defineMarkLower,
  plotProviderKey,
} from './lower';
