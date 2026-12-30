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
  PlotLowerOptions,
  PlotProviderParams,
  PlotStandaloneOptions,
  ReplaceMarkLowerDefinition,
} from './lower';
export {
  BUILTIN_MARK_LOWERS,
  createPlotCompositeDefinitions,
  createPlotProvider,
  createPlotProviderContribution,
  defineMarkLower,
  plotProviderKey,
  resolveMarkLowerRegistry,
} from './lower';
