import type { PlotLowerOptions, PlotDefinitions } from '@retikz/plot';
import type { buildPlotExtensionAuthoring } from '@retikz/plot-react';

import { mergeThemeDefinitions } from '../_shared';

type PlotAuthoringBindings = Readonly<Pick<ReturnType<typeof buildPlotExtensionAuthoring>['runtime'], 'resolveLabel'>>;

/** 将上下文中的 Plot 主题定义合并进图表自身的 `lowerOptions`（显式定义排在后方优先）；无外层主题定义时原样返回 */
export const mergeAmbientPlotThemeDefinitions = (
  lowerOptions: PlotLowerOptions | undefined,
  ambientThemeDefinitions: PlotDefinitions['plotThemeDefinitions'],
): PlotLowerOptions | undefined => {
  if (ambientThemeDefinitions === undefined || ambientThemeDefinitions.length === 0) return lowerOptions;

  const explicit = lowerOptions?.definitions?.plotThemeDefinitions;

  return {
    ...lowerOptions,
    definitions: {
      ...lowerOptions?.definitions,
      plotThemeDefinitions: mergeThemeDefinitions(ambientThemeDefinitions, explicit),
    },
  };
};

/** 将 `<ChartExtension>` 收集到的 Plot 运行期回调合并进 `lowerOptions`（显式 `lowerOptions` 优先）；无运行期回调时原样返回 */
export const mergePlotRuntimeLowerOptions = (
  lowerOptions: PlotLowerOptions | undefined,
  bindings: PlotAuthoringBindings | undefined,
): PlotLowerOptions | undefined => {
  if (bindings?.resolveLabel === undefined) return lowerOptions;

  return {
    ...lowerOptions,
    resolveLabel: { ...bindings.resolveLabel, ...lowerOptions?.resolveLabel },
  };
};
