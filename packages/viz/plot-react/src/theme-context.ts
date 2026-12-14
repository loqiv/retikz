import type { PlotThemeDefinition } from '@retikz/plot';
import { createContext, useContext } from 'react';

/** 向 Plot 后代传递主题定义的上下文 */
export const PlotThemeDefinitionsContext = createContext<ReadonlyArray<PlotThemeDefinition> | undefined>(undefined);

/** 按外层到局部的顺序叠加 Plot 定义；显式空数组仍表示提供了一层定义 */
export const mergePlotThemeDefinitions = (
  ambient: ReadonlyArray<PlotThemeDefinition> | undefined,
  local: ReadonlyArray<PlotThemeDefinition> | undefined,
): ReadonlyArray<PlotThemeDefinition> | undefined => {
  if (ambient === undefined) return local;
  return local === undefined ? ambient : [...ambient, ...local];
};

/**
 * 读取当前上下文中注入的 Plot 主题定义列表
 * @returns 上下文中的 Plot 主题定义数组；未注入时返回 `undefined`
 */
export const usePlotThemeDefinitions = (): ReadonlyArray<PlotThemeDefinition> | undefined =>
  useContext(PlotThemeDefinitionsContext);
