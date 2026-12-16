import type { ChartThemeDefinition } from '@retikz/chart';
import type { ThemeDefinition } from '@retikz/core';
import type { LaneThemeDefinition } from '@retikz/lane';
import type { LinkThemeDefinition } from '@retikz/link';
import type { FlowThemeDefinition } from '@retikz/link/flow';
import type { PlotThemeDefinition } from '@retikz/plot';
import type { TableThemeDefinition } from '@retikz/table';
import { createContext, useContext } from 'react';

import {
  logicFigureCoreTheme,
  logicFigureFlowTheme,
  logicFigureLaneTheme,
  logicFigureLinkTheme,
} from '../../../logic-figure';
import { PreviewChartThemeDefinitions } from './chart';
import { PreviewCoreThemeDefinitions } from './core';
import { PreviewPlotThemeDefinitions } from './plot';
import { PreviewTableThemeDefinitions } from './table';

/** docs reference preset 的 owner-local definition arrays */
export type PreviewThemeDefinitions = Readonly<{
  core: ReadonlyArray<ThemeDefinition>;
  link: ReadonlyArray<LinkThemeDefinition>;
  lane: ReadonlyArray<LaneThemeDefinition>;
  flow: ReadonlyArray<FlowThemeDefinition>;
  plot: ReadonlyArray<PlotThemeDefinition>;
  chart: ReadonlyArray<ChartThemeDefinition>;
  table: ReadonlyArray<TableThemeDefinition>;
}>;

/** docs reference preset 的稳定 definition bundle */
export const PreviewThemeDefinitionBundle: PreviewThemeDefinitions = Object.freeze({
  core: [...PreviewCoreThemeDefinitions, logicFigureCoreTheme],
  link: [logicFigureLinkTheme],
  lane: [logicFigureLaneTheme],
  flow: [logicFigureFlowTheme],
  plot: PreviewPlotThemeDefinitions,
  chart: PreviewChartThemeDefinitions,
  table: PreviewTableThemeDefinitions,
});

export const PreviewThemeDefinitionsContext = createContext<PreviewThemeDefinitions>(PreviewThemeDefinitionBundle);

/** 读取 embedded Layout 边界需要显式传递的 owner-local definitions */
export const usePreviewThemeDefinitions = (): PreviewThemeDefinitions => useContext(PreviewThemeDefinitionsContext);
