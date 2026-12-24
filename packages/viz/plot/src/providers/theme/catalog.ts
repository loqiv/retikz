import type { CssColorValue, ThemeMode } from '@retikz/core';
import { getDefaultCoreThemeColors } from '@retikz/core';
import type { NonEmptyReadonlyArray } from '@retikz/foundation';

import type { IRPlotDefaults } from '../../schemas';
import {
  getNeutralAxisDefaults,
  getNeutralLegendDefaults,
  getNeutralPaletteDefaults,
  getNeutralPlotAreaDefaults,
  getNeutralTypographyDefaults,
} from './presets';

/** 构造随主题明暗模式变化的中性 Plot 视觉默认值基线 */
export const buildNeutralPlotDefaults = (
  mode: ThemeMode,
  categorical: NonEmptyReadonlyArray<CssColorValue> = getDefaultCoreThemeColors(mode).categorical,
): IRPlotDefaults => ({
  plotArea: getNeutralPlotAreaDefaults(mode),
  typography: getNeutralTypographyDefaults(mode),
  axis: getNeutralAxisDefaults(mode),
  legend: getNeutralLegendDefaults(mode),
  palette: getNeutralPaletteDefaults(categorical),
});
